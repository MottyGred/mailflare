import { authFetch } from "@/lib/auth/client";
import { PRO_BRAND_KEY } from "./pro-templates-utils";

/**
 * Keeps the template brands of this account the same on every device. The
 * server copy wins; this device's localStorage is a cache that makes the
 * dialog open instantly and lets the composer recognise template images.
 */

type Brands = Record<string, Record<string, string>>;

let pending: Promise<Brands | null> | null = null;

function writeLocal(mailboxId: string, brand: Record<string, string>) {
	try {
		localStorage.setItem(`${PRO_BRAND_KEY}${mailboxId}`, JSON.stringify(brand));
	} catch {
		// Storage off: the server copy still holds it.
	}
}

function readLocal(mailboxId: string): string | null {
	try {
		return localStorage.getItem(`${PRO_BRAND_KEY}${mailboxId}`);
	} catch {
		return null;
	}
}

/** Fetches the account's brands once per page load and copies them into this device's cache. */
export function loadTemplateBrands(force = false): Promise<Brands | null> {
	if (pending && !force) return pending;
	pending = authFetch("/api/settings/template-brand", { cache: "no-store" })
		.then(async (response) => {
			if (!response.ok) return null;
			const { brands } = (await response.json()) as { brands?: Brands };
			for (const [mailboxId, brand] of Object.entries(brands ?? {})) writeLocal(mailboxId, brand);
			return brands ?? {};
		})
		.catch(() => null);
	return pending;
}

/** The server's brand for a mailbox; a brand saved only on this device (before syncing existed) is uploaded once. */
export async function syncTemplateBrand(mailboxId: string): Promise<string | null> {
	const brands = await loadTemplateBrands(true);
	if (!brands) return null;
	if (brands[mailboxId]) return JSON.stringify(brands[mailboxId]);
	const local = readLocal(mailboxId);
	if (local) {
		try {
			void saveTemplateBrandNow(mailboxId, JSON.parse(local) as Record<string, string>);
		} catch {
			// Not a brand: leave it.
		}
	}
	return null;
}

function saveTemplateBrandNow(mailboxId: string, brand: Record<string, string>) {
	return authFetch("/api/settings/template-brand", {
		method: "PUT",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ mailboxId, brand }),
	}).catch(() => undefined);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Saves on this device at once and on the server after typing pauses. */
export function saveTemplateBrand(mailboxId: string, brand: Record<string, string>) {
	writeLocal(mailboxId, brand);
	clearTimeout(timers.get(mailboxId));
	timers.set(mailboxId, setTimeout(() => {
		timers.delete(mailboxId);
		void saveTemplateBrandNow(mailboxId, brand);
	}, 700));
}
