import { getCurrentUser } from "@/lib/auth/cookies";
import { getLogoForUser } from "@/lib/branding/service";
import { getEnvAsync } from "@/lib/cloudflare";
import { getLicenseEntitlements } from "@/lib/licenses/service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// The logo for whoever asks: a signed-in user's client domain logo, else the installation's wide logo
// (Admin > Branding). 404 when neither is set.
async function findLogo() {
	const env = await getEnvAsync();
	if (!(await getLicenseEntitlements(env)).canCustomizeBranding) return null;
	const user = await getCurrentUser(env).catch(() => null);
	return getLogoForUser(env, user?.email);
}

const headers = (contentType: string) => ({
	"Content-Type": contentType,
	// Differs per user, so only the browser may keep it.
	"Cache-Control": "private, max-age=300",
	"X-Content-Type-Options": "nosniff",
	// An SVG opened directly must not run scripts.
	"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
});

export async function GET() {
	const object = await findLogo();
	if (!object) return new Response("Not found", { status: 404 });
	return new Response(object.body, { headers: headers(object.httpMetadata?.contentType ?? "image/png") });
}

export async function HEAD() {
	const object = await findLogo();
	if (!object) return new Response(null, { status: 404 });
	await object.body?.cancel();
	return new Response(null, { headers: headers(object.httpMetadata?.contentType ?? "image/png") });
}
