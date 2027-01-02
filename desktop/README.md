# MailDesign for Windows

A small native app (Tauri 2, Rust + WebView2) that opens
`https://mail.adesign.do/escritorio` in its own window. Nothing of the web app
is bundled: every web deploy reaches the app at once.

What the native side adds (`src-tauri/src/lib.rs`, `src-tauri/src/bridge.js`):

- Tray icon: open, compose, start with Windows (on by default, starts hidden), quit.
  Closing the window hides it to the tray.
- Native notifications for new inbox mail and the unread count in the tray tooltip
  (the bridge checks when the page's live connection announces a change, and every
  five minutes besides; every minute while that connection is down).
- In the tray or minimised, the page stops drawing and WebView2 is asked to use
  less memory (`set_in_background`); scripts keep running so mail still arrives.
- Default mail app: registers `mailto:`; links open the composer through
  `/escritorio?mailto=...`, without reloading a page that is already open
  (`window.__maildesignOpen`, set by the desktop view).
- Links to other sites open in the default browser. One instance only.

## Build

Needs Node 24 and Rust (MSVC toolchain) on Windows.

```bash
cd desktop
npm install
npm run dev     # run against the live site
npm run build   # NSIS installer in src-tauri/target/release/bundle/nsis/
npm run icons   # regenerate src-tauri/icons from icon-source.png
```

CI: `.github/workflows/desktop-windows.yml` builds the installer on every change
under `desktop/` and, on `cloudflare-adesign`, publishes it as the `windows-app`
release (`https://mail.adesign.do/descargar/windows`).

The installer is not code-signed yet, so SmartScreen warns on first run.
