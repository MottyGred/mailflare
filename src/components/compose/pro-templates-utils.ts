/**
 * Ready-made professional email layouts (header, body, footer), built as
 * email-safe HTML: one 600px table, inline styles only, no scripts or classes,
 * so Gmail, Outlook and phones show them the same. Pure: tested in
 * tests/pro-templates.test.mjs.
 */

export type ProTemplateId = "classic" | "band" | "minimal" | "announcement" | "quote";

export type ProBrand = {
	/** Company or sender name, shown as the header when there is no logo. */
	name: string;
	/** Accent colour, #rrggbb. */
	color: string;
	/** Public https address of a logo image; empty shows the name instead. */
	logoUrl: string;
	phone: string;
	address: string;
	website: string;
	/** Small print at the very bottom (legal note, slogan). */
	note: string;
};

export const PRO_TEMPLATE_IDS: ProTemplateId[] = ["classic", "band", "minimal", "announcement", "quote"];

export const PRO_BRAND_COLORS = ["#c4069f", "#755bcf", "#1994d2", "#0f172a", "#16a34a", "#dc2626", "#ea580c", "#0d9488"] as const;

const FONT = "font-family:Arial,Helvetica,sans-serif";
const TEXT = "#334155";
const MUTED = "#64748b";

export function escapeHtml(value: string): string {
	return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Only a plain #rrggbb colour reaches the HTML; anything else becomes the brand magenta. */
export function safeColor(value: string): string {
	return /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : PRO_BRAND_COLORS[0];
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
	const name = escapeHtml(brand.name.trim() || " ");
	if (logo) return `<img src="${escapeHtml(logo)}" alt="${name}" height="40" style="display:block;height:40px;max-width:220px;border:0">`;
	return `<span style="${FONT};font-size:22px;font-weight:bold;letter-spacing:-0.3px;color:${onColor ? "#ffffff" : safeColor(brand.color)}">${name}</span>`;
}

function paragraph(text: string, extra = ""): string {
	return `<p style="margin:0 0 16px;${FONT};font-size:15px;line-height:1.6;color:${TEXT}${extra}">${text}</p>`;
}

function contactLine(brand: ProBrand): string {
	const parts: string[] = [];
	if (brand.phone.trim()) parts.push(escapeHtml(brand.phone.trim()));
	const href = websiteHref(brand.website);
	if (href) parts.push(`<a href="${escapeHtml(href)}" style="color:${safeColor(brand.color)};text-decoration:none">${escapeHtml(websiteLabel(brand.website))}</a>`);
	return parts.join(" &nbsp;·&nbsp; ");
}

function footer(brand: ProBrand, background: string): string {
	const lines = [
		brand.name.trim() ? `<strong style="color:${TEXT}">${escapeHtml(brand.name.trim())}</strong>` : "",
		brand.address.trim() ? escapeHtml(brand.address.trim()) : "",
		contactLine(brand),
		brand.note.trim() ? `<span style="font-size:11px;color:#94a3b8">${escapeHtml(brand.note.trim())}</span>` : "",
	].filter(Boolean);
	return `<tr><td style="padding:20px 32px;background:${background};${FONT};font-size:12px;line-height:1.7;color:${MUTED}">${lines.join("<br>")}</td></tr>`;
}

function frame(rows: string): string {
	return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:#ffffff;border:1px solid #e2e8f0">${rows}</table><p><br></p>`;
}

const GREETING = "Hola [Nombre],";
const BODY = "Escribe aquí tu mensaje. Este espacio es el cuerpo del correo: puedes cambiar el texto, añadir listas o enlaces.";
const CLOSING = "Saludos cordiales,";

function signoff(brand: ProBrand): string {
	return paragraph(`${CLOSING}<br><strong>${escapeHtml(brand.name.trim() || " ")}</strong>`, ";margin-bottom:0");
}

function standardBody(brand: ProBrand): string {
	return paragraph(GREETING) + paragraph(BODY) + signoff(brand);
}

/** The whole email for one layout and brand, ready to put in the composer. */
export function renderProTemplate(id: ProTemplateId, brand: ProBrand): string {
	const color = safeColor(brand.color);
	switch (id) {
		case "classic":
			return frame(
				`<tr><td style="padding:24px 32px;border-bottom:3px solid ${color}">${logoOrName(brand, false)}</td></tr>`
				+ `<tr><td style="padding:32px">${standardBody(brand)}</td></tr>`
				+ footer(brand, "#f8fafc"),
			);
		case "band":
			return frame(
				`<tr><td style="padding:28px 32px;background:${color}">${logoOrName(brand, true)}</td></tr>`
				+ `<tr><td style="padding:32px">${standardBody(brand)}</td></tr>`
				+ footer(brand, "#f1f5f9"),
			);
		case "minimal":
			return frame(
				`<tr><td style="height:4px;line-height:4px;font-size:0;background:${color}">&nbsp;</td></tr>`
				+ `<tr><td style="padding:28px 32px 8px">${logoOrName(brand, false)}</td></tr>`
				+ `<tr><td style="padding:16px 32px 28px">${standardBody(brand)}</td></tr>`
				+ footer(brand, "#ffffff"),
			);
		case "announcement": {
			const href = websiteHref(brand.website) || "https://";
			return frame(
				`<tr><td style="padding:24px 32px;background:${color}">${logoOrName(brand, true)}</td></tr>`
				+ `<tr><td style="padding:36px 32px 8px"><h1 style="margin:0;${FONT};font-size:26px;line-height:1.25;color:#0f172a">Título de tu anuncio</h1></td></tr>`
				+ `<tr><td style="padding:16px 32px 8px">${paragraph(GREETING)}${paragraph("Cuéntale a tus clientes la novedad en dos o tres frases claras: qué es, por qué les sirve y qué deben hacer.")}</td></tr>`
				+ `<tr><td style="padding:0 32px 32px"><a href="${escapeHtml(href)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:${color};${FONT};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">Ver más</a></td></tr>`
				+ footer(brand, "#f8fafc"),
			);
		}
		case "quote": {
			const cell = `padding:10px 12px;border-bottom:1px solid #e2e8f0;${FONT};font-size:14px;color:${TEXT}`;
			const head = `padding:10px 12px;background:#f1f5f9;${FONT};font-size:12px;font-weight:bold;text-transform:uppercase;color:${MUTED}`;
			const row = (concept: string, qty: string, price: string) => `<tr><td style="${cell}">${concept}</td><td style="${cell};text-align:center">${qty}</td><td style="${cell};text-align:right">${price}</td></tr>`;
			return frame(
				`<tr><td style="padding:24px 32px;border-bottom:3px solid ${color}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td>${logoOrName(brand, false)}</td><td style="text-align:right;${FONT};font-size:13px;color:${MUTED}">Cotización N.º [000]<br>Fecha: [dd/mm/aaaa]</td></tr></table></td></tr>`
				+ `<tr><td style="padding:32px 32px 8px">${paragraph(GREETING)}${paragraph("Gracias por tu interés. Te compartimos la cotización solicitada:")}</td></tr>`
				+ `<tr><td style="padding:0 32px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td style="${head}">Concepto</td><td style="${head};text-align:center">Cant.</td><td style="${head};text-align:right">Precio</td></tr>${row("Servicio o producto", "1", "RD$ 0.00")}${row("Servicio o producto", "1", "RD$ 0.00")}<tr><td colspan="2" style="padding:12px;${FONT};font-size:15px;font-weight:bold;color:#0f172a;text-align:right">Total</td><td style="padding:12px;${FONT};font-size:15px;font-weight:bold;color:${color};text-align:right">RD$ 0.00</td></tr></table></td></tr>`
				+ `<tr><td style="padding:0 32px 32px">${paragraph("Esta cotización es válida por 15 días. Quedamos atentos a cualquier pregunta.")}${signoff(brand)}</td></tr>`
				+ footer(brand, "#f8fafc"),
			);
		}
	}
}

/** Fills empty brand fields from the mailbox: its display name and its domain as the website. */
export function defaultBrand(mailbox: { displayName?: string | null; hostname?: string | null } | null): ProBrand {
	return {
		name: mailbox?.displayName?.trim() || "",
		color: PRO_BRAND_COLORS[0],
		logoUrl: "",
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
		return next;
	} catch {
		return fallback;
	}
}
