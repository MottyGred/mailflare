import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { appSettings } from "@/db/schema";
import type { Branding } from "./types";
import { getLicenseEntitlements } from "@/lib/licenses/service";

export const APP_SETTINGS_ID = "default";
export const DEFAULT_APP_NAME = "Mailflare";
export const BRANDING_ICON_KEY = "branding/app-icon";
// The logo has no column: its presence in the bucket is the setting, so it needs no migration.
export const BRANDING_LOGO_KEY = "branding/app-logo";

// One logo per client domain, for installations that host several clients: a user sees the logo of
// their own address's domain, else the installation's.
export const BRANDING_DOMAIN_LOGO_PREFIX = "branding/domain-logos/";

export function domainLogoKey(hostname: string): string | null {
	const host = hostname.trim().toLowerCase();
	return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? `${BRANDING_DOMAIN_LOGO_PREFIX}${host}` : null;
}

export function emailDomain(email: string | null | undefined): string | null {
	const at = email?.lastIndexOf("@") ?? -1;
	return email && at > 0 ? email.slice(at + 1).toLowerCase() : null;
}

/** The logo object a user should see: their domain's, else the installation's. */
export async function getLogoForUser(env: CloudflareEnv, email: string | null | undefined) {
	const key = domainLogoKey(emailDomain(email) ?? "");
	const own = key ? await env.BUCKET.get(key).catch(() => null) : null;
	return own ?? (await env.BUCKET.get(BRANDING_LOGO_KEY).catch(() => null));
}

export async function listDomainLogos(env: CloudflareEnv): Promise<string[]> {
	const listed = await env.BUCKET.list({ prefix: BRANDING_DOMAIN_LOGO_PREFIX }).catch(() => null);
	return (listed?.objects ?? []).map((object) => object.key.slice(BRANDING_DOMAIN_LOGO_PREFIX.length));
}

export async function setDomainLogo(env: CloudflareEnv, hostname: string, logo: File | null): Promise<void> {
	if (!(await getLicenseEntitlements(env)).canCustomizeBranding) {
		throw new Error("A Pro or Team license is required to customize branding");
	}
	const key = domainLogoKey(hostname);
	if (!key) throw new Error("Invalid domain");
	if (logo) await env.BUCKET.put(key, await logo.arrayBuffer(), { httpMetadata: { contentType: logo.type } });
	else await env.BUCKET.delete(key);
}

async function hasStoredLogo(env: CloudflareEnv): Promise<boolean> {
	try {
		return !!(await env.BUCKET.head(BRANDING_LOGO_KEY));
	} catch {
		return false;
	}
}

export async function getBranding(env: CloudflareEnv): Promise<Branding> {
	const entitlements = await getLicenseEntitlements(env);
	if (!entitlements.canCustomizeBranding) {
		return { appName: DEFAULT_APP_NAME, hasCustomIcon: false, canCustomizeBranding: false };
	}

	try {
		const [settings] = await getDb(env)
			.select()
			.from(appSettings)
			.where(eq(appSettings.id, APP_SETTINGS_ID))
			.limit(1);
		return {
			appName: settings?.appName || DEFAULT_APP_NAME,
			hasCustomIcon: !!settings?.iconKey,
			hasCustomLogo: await hasStoredLogo(env),
			canCustomizeBranding: true,
		};
	} catch {
		return { appName: DEFAULT_APP_NAME, hasCustomIcon: false, canCustomizeBranding: true };
	}
}

export async function updateBranding(
	env: CloudflareEnv,
	input: { appName: string; icon?: File | null; logo?: File | null; removeLogo?: boolean },
): Promise<Branding> {
	if (!(await getLicenseEntitlements(env)).canCustomizeBranding) {
		throw new Error("A Pro or Team license is required to customize branding");
	}
	let iconKey: string | undefined;
	if (input.icon) {
		iconKey = BRANDING_ICON_KEY;
		await env.BUCKET.put(iconKey, await input.icon.arrayBuffer(), {
			httpMetadata: { contentType: input.icon.type },
		});
	}

	if (input.logo) {
		await env.BUCKET.put(BRANDING_LOGO_KEY, await input.logo.arrayBuffer(), {
			httpMetadata: { contentType: input.logo.type },
		});
	} else if (input.removeLogo) {
		await env.BUCKET.delete(BRANDING_LOGO_KEY);
	}

	await getDb(env)
		.insert(appSettings)
		.values({
			id: APP_SETTINGS_ID,
			appName: input.appName,
			iconKey: iconKey ?? null,
		})
		.onConflictDoUpdate({
			target: appSettings.id,
			set: {
				appName: input.appName,
				...(iconKey ? { iconKey } : {}),
				updatedAt: new Date(),
			},
		});
	return getBranding(env);
}
