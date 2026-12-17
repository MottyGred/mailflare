/**
 * Short link to the newest Windows installer of MailDesign, which the
 * desktop-windows workflow publishes as the `windows-app` GitHub release.
 */
const LATEST_WINDOWS_INSTALLER = "https://github.com/MottyGred/mailflare/releases/download/windows-app/MailDesign-Setup.exe";

export function GET() {
	return new Response(null, { status: 302, headers: { Location: LATEST_WINDOWS_INSTALLER, "Cache-Control": "no-store" } });
}
