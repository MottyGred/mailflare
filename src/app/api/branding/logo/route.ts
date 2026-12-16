import { BRANDING_LOGO_KEY } from "@/lib/branding/service";
import { getEnvAsync } from "@/lib/cloudflare";
import { getLicenseEntitlements } from "@/lib/licenses/service";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// The installation's wide logo, uploaded on Admin > Branding. 404 when none is set.
export async function GET() {
	const env = await getEnvAsync();
	if (!(await getLicenseEntitlements(env)).canCustomizeBranding) return new Response("Not found", { status: 404 });
	const object = await env.BUCKET.get(BRANDING_LOGO_KEY).catch(() => null);
	if (!object) return new Response("Not found", { status: 404 });
	return new Response(object.body, {
		headers: {
			"Content-Type": object.httpMetadata?.contentType ?? "image/png",
			"Cache-Control": "public, max-age=3600",
			"X-Content-Type-Options": "nosniff",
			// An SVG opened directly must not run scripts.
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		},
	});
}
