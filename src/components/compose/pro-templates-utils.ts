/**
 * Ready-made professional email layouts (header, body, footer), built as
 * email-safe HTML: one full-width table, inline styles only, no scripts or
 * classes, so Gmail, Outlook and phones show them the same. The email has no
 * page background and body text takes the reader's own colour, so it follows
 * the recipient's light or dark theme; only brand colour bands stay coloured.
 * Pure: tested in tests/pro-templates.test.mjs.
 */

export type ProTemplateId = "classic" | "band" | "minimal" | "announcement" | "quote";

export type ProBrand = {
	/** Company name, shown as the header when there is no logo and in capitals in the footer. */
	name: string;
	/** The sender's own name, first line of the footer signature. */
	person: string;
	/** One line under the company: role or what the company does. */
	tagline: string;
	/** Accent colour, #rrggbb. */
	color: string;
	/** Second colour: the sender's name and the end of the footer's gradient line. Empty uses the accent alone. */
	color2: string;
	email: string;
	/** Public https address of a logo image; empty shows the name instead. */
	logoUrl: string;
	/** Public https address of a separate footer logo; empty reuses the header logo. */
	footerLogoUrl: string;
	phone: string;
	address: string;
	website: string;
	/** Small print at the very bottom (legal note, slogan). */
	note: string;
};

export const PRO_TEMPLATE_IDS: ProTemplateId[] = ["classic", "band", "minimal", "announcement", "quote"];

export const PRO_BRAND_COLORS = ["#c4069f", "#755bcf", "#1994d2", "#0f172a", "#16a34a", "#dc2626", "#ea580c", "#0d9488"] as const;

/** Gray contact icons served by this installation at /email-icons/<name>.png (28px, shown at 14px). */
export type ProIcon = "tel" | "web" | "mail" | "map";

const FONT = "font-family:Arial,Helvetica,sans-serif";
/** Readable on white and on near-black, so secondary text works in either theme. */
const MUTED = "#8a94a6";

export function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Only a plain #rrggbb colour reaches the HTML; anything else becomes the brand magenta. */
export function safeColor(value: string): string {
	return /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : PRO_BRAND_COLORS[0];
}

/** The optional second colour: a plain #rrggbb or nothing. */
export function safeColor2(value: string): string {
	return /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : "";
}

/** Only an https origin may serve the footer icons, so recipients can load them. */
export function iconOrigin(origin: string | null | undefined): string {
	try {
		const url = new URL(origin ?? "");
		return url.protocol === "https:" ? url.origin : "";
	} catch {
		return "";
	}
}

/** `steps` colours from `from` to `to`, evenly spaced: a gradient made of table cells, which every mail client shows. */
export function gradientSteps(from: string, to: string, steps: number): string[] {
	const a = [1, 3, 5].map((i) => parseInt(from.slice(i, i + 2), 16));
	const b = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16));
	return Array.from({ length: steps }, (_, step) => {
		const t = steps === 1 ? 0 : step / (steps - 1);
		return `#${a.map((value, i) => Math.round(value + (b[i] - value) * t).toString(16).padStart(2, "0")).join("")}`;
	});
}

/** Only an https image address is used as a logo. */
export function safeLogoUrl(value: string): string {
	const trimmed = value.trim();
	try {
		const url = new URL(trimmed);
		return url.protocol === "https:" ? url.toString() : "";
	} catch {
		return "";
	}
}

/** A website as a link: adds https:// when missing, drops anything that is not http(s). */
export function websiteHref(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return "";
	try {
		const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
		return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
	} catch {
		return "";
	}
}

function websiteLabel(value: string): string {
	return value.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

function logoOrName(brand: ProBrand, onColor: boolean): string {
	const logo = safeLogoUrl(brand.logoUrl);
	const name = escapeHtml(brand.name.trim() || brand.person.trim() || " ");
	if (logo) return `<img src="${escapeHtml(logo)}" alt="${name}" height="40" style="display:block;height:40px;width:auto;max-width:100%;border:0">`;
	return `<span style="${FONT};font-size:22px;font-weight:bold;letter-spacing:-0.3px;color:${onColor ? "#ffffff" : safeColor(brand.color)}">${name}</span>`;
}

function paragraph(text: string, extra = ""): string {
	return `<p style="margin:0 0 16px;${FONT};font-size:15px;line-height:1.6${extra}">${text}</p>`;
}

function contactItem(icon: ProIcon, text: string, href: string, origin: string): string {
	const image = origin ? `<img src="${origin}/email-icons/${icon}.png" width="14" height="14" alt="" style="display:inline-block;vertical-align:middle;border:0;margin-right:5px">` : "";
	const label = `<span style="vertical-align:middle;color:${MUTED}">${escapeHtml(text)}</span>`;
	const inner = href ? `<a href="${escapeHtml(href)}" style="text-decoration:none;color:${MUTED};${FONT};font-size:12px">${image}${label}</a>` : `<span style="${FONT};font-size:12px;color:${MUTED}">${image}${label}</span>`;
	// Inline blocks, not table cells: on a narrow screen the items wrap onto new lines instead of widening the email.
	return `<span style="display:inline-block;margin:0 14px 6px 0;white-space:nowrap">${inner}</span>`;
}

function telHref(phone: string): string {
	const digits = phone.replace(/[^\d+]/g, "");
	return digits.length >= 7 ? `tel:${digits}` : "";
}

function mailHref(email: string): string {
	return /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email.trim()) ? `mailto:${email.trim()}` : "";
}

/**
 * The footer as a signature: logo, a thin divider, the sender's name, the
 * company in spaced capitals and a tagline; a gradient line; then phone, web,
 * email and address with small icons; the note last.
 */
function footer(brand: ProBrand, origin: string): string {
	const color = safeColor(brand.color);
	const color2 = safeColor2(brand.color2);
	const logo = safeLogoUrl(brand.footerLogoUrl ?? "") || safeLogoUrl(brand.logoUrl);
	const person = brand.person.trim();
	const company = brand.name.trim();
	const tagline = brand.tagline.trim();
	const identity = [
		person ? `<div style="${FONT};font-size:15px;line-height:19px;font-weight:bold${color2 ? `;color:${color2}` : ""}">${escapeHtml(person)}</div>` : "",
		company ? `<div style="${FONT};font-size:10px;line-height:14px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;color:${color};padding-top:2px">${escapeHtml(company)}</div>` : "",
		tagline ? `<div style="${FONT};font-size:12px;line-height:16px;color:${MUTED};padding-top:2px">${escapeHtml(tagline)}</div>` : "",
	].join("");
	const logoCell = logo ? `<td width="80" valign="middle" style="width:80px;padding:0 12px 0 0"><img src="${escapeHtml(logo)}" width="80" alt="${escapeHtml(company || person)}" style="display:block;border:0;width:80px;height:auto"></td>` : "";
	const identityCell = identity ? `<td valign="middle" style="padding:0 0 0 ${logo ? "12px" : "0"};${logo ? "border-left:1px solid ${MUTED};" : ""}">${identity}</td>` : "";
	const columns = logo && identity ? 2 : 1;
	const bar = gradientSteps(color, color2 || color, 12).map((step) => `<td style="height:2px;line-height:2px;font-size:0;background:${step}">&nbsp;</td>`).join("");
	const contacts = [
		brand.phone.trim() ? contactItem("tel", brand.phone.trim(), telHref(brand.phone), origin) : "",
		websiteHref(brand.website) ? contactItem("web", websiteLabel(brand.website), websiteHref(brand.website), origin) : "",
		brand.email.trim() ? contactItem("mail", brand.email.trim(), mailHref(brand.email), origin) : "",
	].filter(Boolean).join("");
	const address = brand.address.trim() ? `<div>${contactItem("map", brand.address.trim(), "", origin).replace("white-space:nowrap", "white-space:normal")}</div>` : "";
	const note = brand.note.trim() ? `<p style="margin:10px 0 0;${FONT};font-size:11px;line-height:15px;color:${MUTED}">${escapeHtml(brand.note.trim())}</p>` : "";
	const rows = [
		logoCell || identityCell ? `<tr>${logoCell}${identityCell}</tr>` : "",
		`<tr><td colspan="${columns}" style="padding:10px 0 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;max-width:360px"><tr>${bar}</tr></table></td></tr>`,
		contacts || address ? `<tr><td colspan="${columns}" style="padding:0">${contacts ? `<div style="line-height:16px">${contacts}</div>` : ""}${address}</td></tr>` : "",
	].join("");
	return `<tr><td style="padding:24px 24px 8px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">${rows}</table>${note}</td></tr>`;
}

/** Full width, no background or border: the email fills the reader's screen and sits on its own page colour. */
function frame(rows: string): string {
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;table-layout:fixed;word-wrap:break-word">${rows}</table><p><br></p>`;
}

const GREETING = "Hola [Nombre],";
const BODY = "Escribe aquí tu mensaje. Este espacio es el cuerpo del correo: puedes cambiar el texto, añadir listas o enlaces.";
const CLOSING = "Saludos cordiales,";

/** The footer carries the name, so the body closes with the greeting alone. */
function signoff(): string {
	return paragraph(CLOSING, ";margin-bottom:0");
}

function standardBody(brand: ProBrand): string {
	return paragraph(GREETING) + paragraph(BODY) + signoff();
}

/** The whole email for one layout and brand, ready to put in the composer. */
export function renderProTemplate(id: ProTemplateId, brand: ProBrand, assetOrigin?: string | null): string {
	const color = safeColor(brand.color);
	const origin = iconOrigin(assetOrigin);
	switch (id) {
		case "classic":
			return frame(
				`<tr><td style="padding:24px;border-bottom:3px solid ${color}">${logoOrName(brand, false)}</td></tr>`
				+ `<tr><td style="padding:28px 24px">${standardBody(brand)}</td></tr>`
				+ footer(brand, origin),
			);
		case "band":
			return frame(
				`<tr><td style="padding:24px;background:${color}">${logoOrName(brand, true)}</td></tr>`
				+ `<tr><td style="padding:28px 24px">${standardBody(brand)}</td></tr>`
				+ footer(brand, origin),
			);
		case "minimal":
			return frame(
				`<tr><td style="height:4px;line-height:4px;font-size:0;background:${color}">&nbsp;</td></tr>`
				+ `<tr><td style="padding:28px 24px 8px">${logoOrName(brand, false)}</td></tr>`
				+ `<tr><td style="padding:16px 24px 28px">${standardBody(brand)}</td></tr>`
				+ footer(brand, origin),
			);
		case "announcement": {
			const href = websiteHref(brand.website) || "https://";
			return frame(
				`<tr><td style="padding:24px;background:${color}">${logoOrName(brand, true)}</td></tr>`
				+ `<tr><td style="padding:32px 24px 8px"><h1 style="margin:0;${FONT};font-size:26px;line-height:1.25">Título de tu anuncio</h1></td></tr>`
				+ `<tr><td style="padding:16px 24px 8px">${paragraph(GREETING)}${paragraph("Cuéntale a tus clientes la novedad en dos o tres frases claras: qué es, por qué les sirve y qué deben hacer.")}</td></tr>`
				+ `<tr><td style="padding:0 24px 28px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:${color};${FONT};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">Ver más</a></td></tr>`
				+ footer(brand, origin),
			);
		}
		case "quote": {
			const cell = `padding:10px 8px;border-bottom:1px solid ${MUTED};${FONT};font-size:14px`;
			const head = `padding:10px 8px;border-bottom:2px solid ${color};${FONT};font-size:12px;font-weight:bold;text-transform:uppercase;color:${MUTED}`;
			const row = (concept: string, qty: string, price: string) => `<tr><td style="${cell}">${concept}</td><td style="${cell};text-align:center">${qty}</td><td style="${cell};text-align:right">${price}</td></tr>`;
			return frame(
				`<tr><td style="padding:24px 24px 18px;border-bottom:3px solid ${color};font-size:0"><div style="display:inline-block;vertical-align:middle;width:100%;max-width:300px;margin-bottom:6px">${logoOrName(brand, false)}</div><div style="display:inline-block;vertical-align:middle;width:100%;max-width:240px;margin-bottom:6px;${FONT};font-size:13px;line-height:18px;color:${MUTED}">Cotización N.º [000]<br>Fecha: [dd/mm/aaaa]</div></td></tr>`
				+ `<tr><td style="padding:28px 24px 8px">${paragraph(GREETING)}${paragraph("Gracias por tu interés. Te compartimos la cotización solicitada:")}</td></tr>`
				+ `<tr><td style="padding:0 24px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td style="${head}">Concepto</td><td style="${head};text-align:center">Cant.</td><td style="${head};text-align:right">Precio</td></tr>${row("Servicio o producto", "1", "RD$ 0.00")}${row("Servicio o producto", "1", "RD$ 0.00")}<tr><td colspan="2" style="padding:12px;${FONT};font-size:15px;font-weight:bold;text-align:right">Total</td><td style="padding:12px;${FONT};font-size:15px;font-weight:bold;color:${color};text-align:right">RD$ 0.00</td></tr></table></td></tr>`
				+ `<tr><td style="padding:0 24px 28px">${paragraph("Esta cotización es válida por 15 días. Quedamos atentos a cualquier pregunta.")}${signoff()}</td></tr>`
				+ footer(brand, origin),
			);
		}
	}
}

/** Fills brand fields from the mailbox: its display name as the sender, its address and its domain as the website. */
export function defaultBrand(mailbox: { displayName?: string | null; hostname?: string | null; localPart?: string | null } | null): ProBrand {
	return {
		name: "",
		person: mailbox?.displayName?.trim() || "",
		tagline: "",
		color: PRO_BRAND_COLORS[0],
		color2: "",
		email: mailbox?.localPart && mailbox.hostname ? `${mailbox.localPart}@${mailbox.hostname}` : "",
		logoUrl: "",
		footerLogoUrl: "",
		phone: "",
		address: "",
		website: mailbox?.hostname ? `www.${mailbox.hostname}` : "",
		note: "",
	};
}

/** Reads a saved brand back over the defaults, ignoring unknown or non-text fields. */
export function parseStoredBrand(value: string | null, fallback: ProBrand): ProBrand {
	if (!value) return fallback;
	try {
		const parsed = JSON.parse(value) as Record<string, unknown>;
		const next = { ...fallback };
		for (const key of Object.keys(fallback) as Array<keyof ProBrand>) {
			if (typeof parsed[key] === "string") next[key] = (parsed[key] as string).slice(0, 300);
		}
		next.color = safeColor(next.color);
		next.color2 = safeColor2(next.color2);
		return next;
	} catch {
		return fallback;
	}
}

/** localStorage key prefix of the saved brand, one per mailbox. */
export const PRO_BRAND_KEY = "adesign-mail:pro-brand:";

/** The logo addresses of saved brands, read from stored values. */
export function brandLogoUrls(storedValues: Array<string | null>): Set<string> {
	const urls = new Set<string>();
	for (const value of storedValues) {
		if (!value) continue;
		try {
			const parsed = JSON.parse(value) as Record<string, unknown>;
			for (const key of ["logoUrl", "footerLogoUrl"]) {
				const url = typeof parsed[key] === "string" ? safeLogoUrl(parsed[key] as string) : "";
				if (url) urls.add(url);
			}
		} catch {
			// Not a brand: skip it.
		}
	}
	return urls;
}

/**
 * Whether the composer may load an image a template put in the body: this
 * site's footer icons, or a logo the sender saved in a brand. Anything else
 * (images quoted from someone else's mail) stays held back until sending.
 */
export function isTemplateImage(href: string, origin: string, logos: Set<string>): boolean {
	const own = iconOrigin(origin);
	if (own && href.startsWith(`${own}/email-icons/`) && /^[a-z]+\.png$/.test(href.slice(own.length + "/email-icons/".length))) return true;
	return logos.has(href);
}
