/** Set for the rest of the app session when the person chose the full web version from the phone view. */
export const CLASSIC_VIEW_KEY = "adesign-mail:classic-view";
/** The same choice as a session cookie, so the server can send the app straight to the right view. */
export const CLASSIC_VIEW_COOKIE = "adesign-mail-classic";
/** Added to the user agent by the MailDesign app (mobile/capacitor.config.json, appendUserAgent). */
export const NATIVE_APP_USER_AGENT = /MailDesign/;

export function prefersClassicView(): boolean {
	try {
		return sessionStorage.getItem(CLASSIC_VIEW_KEY) === "1";
	} catch {
		return false;
	}
}

/** Remembers the full web version for this app session, on the client and for the server. */
export function rememberClassicView(): void {
	try {
		sessionStorage.setItem(CLASSIC_VIEW_KEY, "1");
	} catch {
		// Without storage the app returns to the phone view on the next start, which is fine.
	}
	document.cookie = `${CLASSIC_VIEW_COOKIE}=1; path=/; samesite=lax; secure`;
}

/**
 * Where the server sends a signed-in person who opens `/`: inside the MailDesign
 * app the inbox is the phone view, so the app goes there in one step instead of
 * loading the classic inbox first and being moved (which played the opening
 * twice). Pure; tested in tests/mobile-view.test.mjs.
 */
export function serverLandingFor(landing: string, userAgent: string | null, classicCookie: string | undefined): string {
	if (classicCookie === "1" || !userAgent || !NATIVE_APP_USER_AGENT.test(userAgent)) return landing;
	return landing === "/inbox" ? "/m" : landing;
}
