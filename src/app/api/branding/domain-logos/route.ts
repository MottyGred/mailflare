import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { domains } from "@/db/schema";
import { assertPrimaryAdmin } from "@/lib/auth/admin";
import { requireUser } from "@/lib/auth/cookies";
import { listDomainLogos, setDomainLogo } from "@/lib/branding/service";
import { getEnv } from "@/lib/cloudflare";
import { BRANDING_LOGO_TYPES, isBrandingIcon, MAX_BRANDING_ICON_SIZE } from "../utils";

async function requirePrimaryAdmin(request: Request) {
	const env = getEnv();
	try {
		assertPrimaryAdmin(await requireUser(env, request));
		return env;
	} catch {
		return null;
	}
}

// The client domains that have their own logo.
export async function GET(request: Request) {
	const env = await requirePrimaryAdmin(request);
	if (!env) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	return NextResponse.json({ domains: await listDomainLogos(env) }, { headers: { "Cache-Control": "no-store" } });
}

// Sets (form field `logo`) or removes (no file) the logo of one managed domain.
export async function PUT(request: Request) {
	const env = await requirePrimaryAdmin(request);
	if (!env) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	const form = await request.formData();
	const hostname = String(form.get("domain") ?? "").trim().toLowerCase();
	const [domain] = await getDb(env).select({ id: domains.id }).from(domains).where(eq(domains.hostname, hostname)).limit(1);
	if (!domain) return NextResponse.json({ error: "Unknown domain" }, { status: 404 });
	const value = form.get("logo");
	const logo = isBrandingIcon(value) && value.size > 0 ? value : null;
	if (logo && !BRANDING_LOGO_TYPES.includes(logo.type)) {
		return NextResponse.json({ error: "Use an SVG, PNG, JPEG, or WebP logo" }, { status: 400 });
	}
	if (logo && logo.size > MAX_BRANDING_ICON_SIZE) {
		return NextResponse.json({ error: "Logo must be 2 MB or smaller" }, { status: 413 });
	}
	try {
		await setDomainLogo(env, hostname, logo);
		return NextResponse.json({ domains: await listDomainLogos(env) });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Unable to update the logo";
		return NextResponse.json({ error: message }, { status: /license is required/i.test(message) ? 403 : 500 });
	}
}
