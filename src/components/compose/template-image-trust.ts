import { brandLogoUrls, isTemplateImage, PRO_BRAND_KEY } from "./pro-templates-utils";

/** Composer predicate: shows the sender's own template images (saved brand logos, this site's icons) while editing. */
export function trustedTemplateImage(href: string): boolean {
	if (typeof window === "undefined") return false;
	let logos = new Set<string>();
	try {
		const values: Array<string | null> = [];
		for (let index = 0; index < localStorage.length; index += 1) {
			const key = localStorage.key(index);
			if (key?.startsWith(PRO_BRAND_KEY)) values.push(localStorage.getItem(key));
		}
		logos = brandLogoUrls(values);
	} catch {
		// Storage off: only this site's icons are shown.
	}
	return isTemplateImage(href, window.location.origin, logos);
}
