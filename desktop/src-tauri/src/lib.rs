//! MailDesign for Windows: a native window around mail.adesign.do/escritorio
//! with a tray icon, start with Windows, native notifications for new mail
//! and MailDesign as the handler of mailto: links.
//!
//! The mail screens themselves come from the website, so every web deploy
//! reaches the app without a new installer. Only this shell needs a release.

use tauri::{
	menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
	tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
	webview::NewWindowResponse,
	AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt as AutostartExt};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

const APP_HOST: &str = "mail.adesign.do";
const START_URL: &str = "https://mail.adesign.do/escritorio";
const TRAY_ID: &str = "maildesign";
/// Passed by the "start with Windows" entry, so the app starts hidden in the tray.
const HIDDEN_ARG: &str = "--minimized";

/// Runs in every page of the app: marks it as the Windows app and checks for
/// new mail once a minute (unread count on the tray, a notification per new message).
const BRIDGE_SCRIPT: &str = include_str!("bridge.js");

/// Pages of the app itself stay in the window; everything else opens in the default browser.
fn is_app_url(url: &Url) -> bool {
	match url.scheme() {
		"https" => url.host_str() == Some(APP_HOST),
		"about" | "blob" | "data" => true,
		_ => false,
	}
}

/// The desktop view with the composer open on what a mailto: link says.
fn compose_url(mailto: &str) -> Url {
	let mut url = Url::parse(START_URL).expect("start URL");
	url.query_pairs_mut().append_pair("mailto", mailto);
	url
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
	app.get_webview_window("main")
}

/// Tells WebView2 whether anyone is looking. Hidden in the tray or minimised, the page stops drawing
/// and animating and WebView2 gives memory back to Windows; its scripts keep running, so new mail
/// still arrives. Runtimes too old for the memory setting only skip that part.
#[cfg(windows)]
fn set_in_background(window: &WebviewWindow, background: bool) {
	use webview2_com::Microsoft::Web::WebView2::Win32::{
		ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
	};
	use windows::core::Interface;

	let level = if background { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
	let _ = window.with_webview(move |webview| unsafe {
		let controller = webview.controller();
		let _ = controller.SetIsVisible(!background);
		if let Ok(view) = controller.CoreWebView2().and_then(|view| view.cast::<ICoreWebView2_19>()) {
			let _ = view.SetMemoryUsageTargetLevel(level);
		}
	});
}

#[cfg(not(windows))]
fn set_in_background(_window: &WebviewWindow, _background: bool) {}

fn show(app: &AppHandle) {
	if let Some(window) = main_window(app) {
		// Before the window shows, so it opens already drawn.
		set_in_background(&window, false);
		let _ = window.unminimize();
		let _ = window.show();
		let _ = window.set_focus();
	}
}

/// Opens an address of the desktop view in the page that is already loaded, which keeps what the
/// person was reading and shows at once. Any other page (sign-in, settings) loads it instead.
fn open_in_app(window: &WebviewWindow, url: &Url) {
	let _ = window.eval(open_script(url));
}

/// The address goes in as a JSON string: a mailto: link comes from outside and must stay text.
fn open_script(url: &Url) -> String {
	let href = serde_json::Value::from(url.as_str());
	format!("(() => {{ const href = {href}; if (!window.__maildesignOpen?.(href)) window.location.assign(href); }})();")
}

fn open_mailto(app: &AppHandle, mailto: &str) {
	if let Some(window) = main_window(app) {
		open_in_app(&window, &compose_url(mailto));
	}
	show(app);
}

/// Handles the arguments of a launch: a mailto: link to write to, or nothing (just show the window).
fn handle_args(app: &AppHandle, args: &[String]) {
	match args.iter().find(|arg| arg.to_ascii_lowercase().starts_with("mailto:")) {
		Some(mailto) => open_mailto(app, mailto),
		None => show(app),
	}
}

/// The unread count in every inbox, shown on the tray icon's tooltip.
#[tauri::command]
fn set_unread(app: AppHandle, count: u32) {
	if let Some(tray) = app.tray_by_id(TRAY_ID) {
		let tooltip = match count {
			0 => "MailDesign".to_string(),
			1 => "MailDesign · 1 sin leer".to_string(),
			n => format!("MailDesign · {n} sin leer"),
		};
		let _ = tray.set_tooltip(Some(tooltip));
	}
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
	let open = MenuItem::with_id(app, "open", "Abrir MailDesign", true, None::<&str>)?;
	let compose = MenuItem::with_id(app, "compose", "Redactar", true, None::<&str>)?;
	let autostart_on = app.autolaunch().is_enabled().unwrap_or(false);
	let autostart = CheckMenuItem::with_id(app, "autostart", "Iniciar con Windows", true, autostart_on, None::<&str>)?;
	let quit = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;
	let menu = Menu::with_items(app, &[&open, &compose, &PredefinedMenuItem::separator(app)?, &autostart, &PredefinedMenuItem::separator(app)?, &quit])?;

	let mut tray = TrayIconBuilder::with_id(TRAY_ID)
		.tooltip("MailDesign")
		.menu(&menu)
		.show_menu_on_left_click(false)
		.on_menu_event(move |app, event| match event.id().as_ref() {
			"open" => show(app),
			"compose" => {
				if let Some(window) = main_window(app) {
					open_in_app(&window, &Url::parse(&format!("{START_URL}?compose=1")).expect("compose URL"));
				}
				show(app);
			}
			"autostart" => {
				let launcher = app.autolaunch();
				let enabled = launcher.is_enabled().unwrap_or(false);
				let _ = if enabled { launcher.disable() } else { launcher.enable() };
				let _ = autostart.set_checked(launcher.is_enabled().unwrap_or(!enabled));
			}
			"quit" => app.exit(0),
			_ => {}
		})
		.on_tray_icon_event(|tray, event| {
			if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
				show(tray.app_handle());
			}
		});
	if let Some(icon) = app.default_window_icon() {
		tray = tray.icon(icon.clone());
	}
	tray.build(app)?;
	Ok(())
}

fn build_window(app: &AppHandle, start: Url, hidden: bool) -> tauri::Result<WebviewWindow> {
	let opener = app.clone();
	let popup_opener = app.clone();
	let mailto_app = app.clone();
	WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start))
		.title("MailDesign")
		.theme(Some(tauri::Theme::Light))
		.inner_size(1280.0, 820.0)
		.min_inner_size(480.0, 560.0)
		.center()
		.visible(!hidden)
		// The page's own background, so the window never flashes another colour before the first paint.
		.background_color(tauri::window::Color(0xF6, 0xF8, 0xFC, 0xFF))
		.initialization_script(BRIDGE_SCRIPT)
		// A link to another site leaves the app for the default browser; mailto: opens the composer here.
		.on_navigation(move |url| {
			if is_app_url(url) {
				return true;
			}
			if url.scheme() == "mailto" {
				open_mailto(&mailto_app, url.as_str());
				return false;
			}
			let _ = opener.opener().open_url(url.as_str(), None::<&str>);
			false
		})
		// Links that open a new tab (in mail bodies, mostly): our own pages in a popup, the rest in the browser.
		.on_new_window(move |url, _features| {
			if is_app_url(&url) {
				return NewWindowResponse::Allow;
			}
			let _ = popup_opener.opener().open_url(url.as_str(), None::<&str>);
			NewWindowResponse::Deny
		})
		.build()
}

/// Paints the title bar white with dark text, like the app, instead of the Windows accent colour
/// (which colours title bars when "Show accent colour on title bars" is on). Windows 11 only; older
/// versions ignore it and keep their own bar.
#[cfg(windows)]
fn paint_title_bar(window: &WebviewWindow) {
	use std::ffi::c_void;
	use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR};

	// COLORREF is 0x00BBGGRR.
	const CAPTION: u32 = 0x00FF_FFFF;
	const TEXT: u32 = 0x0017_1717;
	const BORDER: u32 = 0x00E5_E5E5;
	let Ok(hwnd) = window.hwnd() else { return };
	for (attribute, colour) in [(DWMWA_CAPTION_COLOR, CAPTION), (DWMWA_TEXT_COLOR, TEXT), (DWMWA_BORDER_COLOR, BORDER)] {
		unsafe {
			let _ = DwmSetWindowAttribute(hwnd, attribute, &colour as *const u32 as *const c_void, std::mem::size_of::<u32>() as u32);
		}
	}
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
	tauri::Builder::default()
		// A second launch (a mailto: link, the Start menu) goes to the running app instead.
		.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| handle_args(app, &args)))
		.plugin(tauri_plugin_deep_link::init())
		.plugin(tauri_plugin_notification::init())
		.plugin(tauri_plugin_opener::init())
		// Size and place are remembered; whether it was showing is not, so a start with Windows stays in the tray.
		.plugin(tauri_plugin_window_state::Builder::default().with_state_flags(StateFlags::all() & !StateFlags::VISIBLE).build())
		.plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, Some(vec![HIDDEN_ARG])))
		.invoke_handler(tauri::generate_handler![set_unread])
		.setup(|app| {
			let handle = app.handle().clone();
			let args: Vec<String> = std::env::args().collect();
			let hidden = args.iter().any(|arg| arg == HIDDEN_ARG);
			let start = args
				.iter()
				.find(|arg| arg.to_ascii_lowercase().starts_with("mailto:"))
				.map(|mailto| compose_url(mailto))
				.unwrap_or_else(|| Url::parse(START_URL).expect("start URL"));

			let window = build_window(&handle, start, hidden)?;
			#[cfg(windows)]
			paint_title_bar(&window);
			if hidden {
				set_in_background(&window, true);
			}
			build_tray(&handle)?;

			// The installer registers mailto:; this keeps it registered for a copy run without installing.
			#[cfg(any(windows, target_os = "linux"))]
			{
				let _ = app.deep_link().register_all();
			}
			let links = handle.clone();
			app.deep_link().on_open_url(move |event| {
				if let Some(url) = event.urls().iter().find(|url| url.scheme() == "mailto") {
					open_mailto(&links, url.as_str());
				}
			});

			// First start after installing: start with Windows, which the tray menu can turn off.
			let marker = app.path().app_config_dir().map(|dir| dir.join("autostart-set"));
			if let Ok(marker) = marker {
				if !marker.exists() {
					let _ = app.autolaunch().enable();
					let _ = std::fs::create_dir_all(marker.parent().unwrap_or(&marker));
					let _ = std::fs::write(&marker, b"1");
				}
			}
			Ok(())
		})
		// Closing the window keeps MailDesign in the tray, so new mail still arrives.
		.on_window_event(|window, event| {
			let Some(view) = main_window(window.app_handle()) else { return };
			match event {
				WindowEvent::CloseRequested { api, .. } => {
					api.prevent_close();
					let _ = window.hide();
					set_in_background(&view, true);
				}
				// Minimising arrives as a resize; coming back (the taskbar, Alt+Tab) as a resize too.
				WindowEvent::Resized(_) => match (window.is_minimized(), window.is_visible()) {
					(Ok(true), _) => set_in_background(&view, true),
					(Ok(false), Ok(true)) => set_in_background(&view, false),
					_ => {}
				},
				_ => {}
			}
		})
		.run(tauri::generate_context!())
		.expect("error while running MailDesign");
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn keeps_app_pages_and_sends_others_out() {
		assert!(is_app_url(&Url::parse("https://mail.adesign.do/escritorio?id=1").unwrap()));
		assert!(is_app_url(&Url::parse("about:blank").unwrap()));
		assert!(!is_app_url(&Url::parse("https://evil.example/mail.adesign.do").unwrap()));
		assert!(!is_app_url(&Url::parse("http://mail.adesign.do/").unwrap()));
		assert!(!is_app_url(&Url::parse("https://mail.adesign.do.evil.example/").unwrap()));
	}

	#[test]
	fn a_mailto_link_cannot_leave_its_string() {
		let script = open_script(&compose_url("mailto:a@b.do?subject=\"});alert(1);//</script>"));
		let start = script.find("const href = ").unwrap() + "const href = ".len();
		let end = script.find("; if (").unwrap();
		let href: String = serde_json::from_str(&script[start..end]).unwrap();
		assert!(href.starts_with("https://mail.adesign.do/escritorio?mailto="));
	}

	#[test]
	fn mailto_opens_the_composer() {
		let url = compose_url("mailto:hola@adesign.do?subject=Hola%20mundo");
		assert_eq!(url.path(), "/escritorio");
		let value = url.query_pairs().find(|(key, _)| key == "mailto").map(|(_, value)| value.into_owned());
		assert_eq!(value.as_deref(), Some("mailto:hola@adesign.do?subject=Hola%20mundo"));
	}
}
