fn main() {
	// The app's pages come from mail.adesign.do, a remote origin, so its one
	// command must be listed to get a permission the capability can grant.
	tauri_build::try_build(
		tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&["set_unread"])),
	)
	.expect("failed to run tauri-build");
}
