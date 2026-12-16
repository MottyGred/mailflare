/**
 * Short link to the newest signed Android APK of MailDesign, which the
 * mobile-android workflow publishes as the `android-app` GitHub release.
 * Opens on a phone without signing in to GitHub.
 */
const LATEST_ANDROID_APK = "https://github.com/MottyGred/mailflare/releases/download/android-app/MailDesign.apk";

export function GET() {
	return new Response(null, { status: 302, headers: { Location: LATEST_ANDROID_APK, "Cache-Control": "no-store" } });
}
