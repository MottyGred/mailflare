/**
 * MailDesign's own menu icons ("trazo de marca", chosen 2026-12-18): a thick rounded line in the logo's
 * magenta with one detail in its blue, and the logo's cut where one line passes behind another.
 * Pure data, drawn on a 24 x 24 grid by `brand-nav-icons.tsx`.
 */

/** `main` is drawn in magenta, `detail` in blue. A `cut` layer hides the lines drawn before it around itself. */
export type BrandIconLayer = { d: string; tone: "main" | "detail"; cut?: boolean };

export const BRAND_ICON_STROKE = 2.1;
/** Width of the gap a `cut` layer leaves around itself, in grid units, on top of the stroke. */
export const BRAND_ICON_GAP = 2.4;

const STAR = "M12 3.6L14.53 9.42L20.84 10.03L16.09 14.23L17.47 20.42L12 17.2L6.53 20.42L7.91 14.23L3.16 10.03L9.47 9.42Z";

export const BRAND_ICONS = {
	inbox: [
		{ d: "M7.5 14.5V6.2Q7.5 4 9.7 4h4.6q2.2 0 2.2 2.2v8.3", tone: "detail" },
		{ d: "M10 9.6q1.7-1.8 4.1-2", tone: "detail" },
		{ d: "M3.5 13v4.5Q3.5 20 6 20h12q2.5 0 2.5-2.5V13M3.5 13H8l1.6 2.5h4.8L16 13h4.5", tone: "main", cut: true },
	],
	starred: [
		{ d: STAR, tone: "main" },
		{ d: "M19.8 1.8v3.4M18.1 3.5h3.4", tone: "detail" },
	],
	sent: [
		{ d: "M21 3 3 10.3l7.4 3.1L13.6 21Z", tone: "main" },
		{ d: "M20.6 3.4 10.6 13.2", tone: "detail" },
	],
	drafts: [
		{ d: "M14 3H8Q6 3 6 5v14q0 2 2 2h8q2 0 2-2V7ZM14 3v4h4", tone: "main" },
		{ d: "M9.3 16.3q2-2.5 5.4-2.9", tone: "detail" },
	],
	archived: [
		{ d: "M5 8.5v9Q5 20 7.5 20h9q2.5 0 2.5-2.5v-9", tone: "main" },
		{ d: "M10 12.5h4", tone: "detail" },
		{ d: "M4.8 4h14.4q1.3 0 1.3 1.3v1.9q0 1.3-1.3 1.3H4.8q-1.3 0-1.3-1.3V5.3Q3.5 4 4.8 4Z", tone: "main", cut: true },
	],
	spam: [
		{ d: "M12 3.2 19 6v5.4q0 5.6-7 9.4-7-3.8-7-9.4V6Z", tone: "main" },
		{ d: "M12 8.3v4.2M12 16h.01", tone: "detail" },
	],
	trash: [
		{ d: "M6 6.5l.9 12.3Q7.1 21 9.2 21h5.6q2.1 0 2.3-2.2L18 6.5M9.5 6.5V5q0-1.5 1.5-1.5h2Q14.5 3.5 14.5 5v1.5", tone: "main" },
		{ d: "M10 10.5v6M14 10.5v6", tone: "detail" },
		{ d: "M4 6.5h16", tone: "main", cut: true },
	],
	calendar: [
		{ d: "M6.5 5h11Q20 5 20 7.5v10Q20 20 17.5 20h-11Q4 20 4 17.5v-10Q4 5 6.5 5ZM4 10h16", tone: "main" },
		{ d: "M8.5 14.6q2-2 5.5-2.2", tone: "detail" },
		{ d: "M8.5 2.8v4.4M15.5 2.8v4.4", tone: "detail", cut: true },
	],
	promotions: [
		{ d: "M3.5 12.2V5Q3.5 3.5 5 3.5h7.2l8.3 8.3q1.1 1.1 0 2.2l-6.5 6.5q-1.1 1.1-2.2 0Z", tone: "main" },
		{ d: "M8 8h.01", tone: "detail" },
	],
	snoozed: [
		{ d: "M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z", tone: "main" },
		{ d: "M12 7.5V12l3 2", tone: "detail" },
	],
	scheduled: [
		{ d: "M20 11V7.5Q20 5 17.5 5h-11Q4 5 4 7.5v10Q4 20 6.5 20H11M4 10h16", tone: "main" },
		{ d: "M8.5 2.8v4.4M15.5 2.8v4.4", tone: "detail", cut: true },
		{ d: "M17 13a4 4 0 1 0 0 8a4 4 0 1 0 0-8ZM17 15.3V17l1.2.8", tone: "detail", cut: true },
	],
	subscriptions: [
		{ d: "M6 16.5V11Q6 5 12 5t6 6v5.5l1.5 1.5h-15ZM10 20.8h4", tone: "main" },
		{ d: "M4 3.5 20 20.5", tone: "detail", cut: true },
	],
} satisfies Record<string, BrandIconLayer[]>;

export type BrandIconName = keyof typeof BRAND_ICONS;

/** Menu addresses of the Email app's sidebar that have a brand icon. */
const BRAND_ICON_BY_HREF: Record<string, BrandIconName> = {
	"/inbox": "inbox",
	"/promotions": "promotions",
	"/starred": "starred",
	"/snoozed": "snoozed",
	"/sent": "sent",
	"/scheduled": "scheduled",
	"/drafts": "drafts",
	"/archived": "archived",
	"/spam": "spam",
	"/trash": "trash",
	"/subscriptions": "subscriptions",
	"/calendar": "calendar",
};

export function brandIconForHref(href: string | undefined): BrandIconName | null {
	return (href && BRAND_ICON_BY_HREF[href]) || null;
}
