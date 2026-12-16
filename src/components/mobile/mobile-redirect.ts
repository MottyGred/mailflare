/** Set for the rest of the app session when the person chose the full web version from the phone view. */
export const CLASSIC_VIEW_KEY = "adesign-mail:classic-view";

export function prefersClassicView(): boolean {
	try {
		return sessionStorage.getItem(CLASSIC_VIEW_KEY) === "1";
	} catch {
		return false;
	}
}
