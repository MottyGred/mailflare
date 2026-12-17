/** Pure checks for the template brand saved per user and mailbox (`template-brand.ts`). */

/** Brand fields a client may save; anything else is dropped. */
export const TEMPLATE_BRAND_FIELDS = ["name", "person", "tagline", "color", "color2", "email", "logoUrl", "footerLogoUrl", "phone", "address", "website", "note"] as const;

export type StoredTemplateBrand = Partial<Record<(typeof TEMPLATE_BRAND_FIELDS)[number], string>>;

/** Keeps known text fields, each at most 300 characters; null when nothing usable is left. */
export function cleanTemplateBrand(value: unknown): StoredTemplateBrand | null {
	if (!value || typeof value !== "object" || Array.isArray(value)) return null;
	const source = value as Record<string, unknown>;
	const brand: StoredTemplateBrand = {};
	for (const key of TEMPLATE_BRAND_FIELDS) {
		if (typeof source[key] === "string") brand[key] = (source[key] as string).slice(0, 300);
	}
	return Object.keys(brand).length ? brand : null;
}
