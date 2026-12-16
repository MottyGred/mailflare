import { assertPrimaryAdmin } from "@/lib/auth/admin";
import { requireUser } from "@/lib/auth/cookies";
import { domainLogoKey } from "@/lib/branding/service";
import { getEnv } from "@/lib/cloudflare";

// One client domain's logo, for the preview on Admin > Branding.
export async function GET(request: Request, { params }: { params: Promise<{ domain: string }> }) {
	const env = getEnv();
	try {
		assertPrimaryAdmin(await requireUser(env, request));
	} catch {
		return new Response("Forbidden", { status: 403 });
	}
	const key = domainLogoKey(decodeURIComponent((await params).domain));
	const object = key ? await env.BUCKET.get(key).catch(() => null) : null;
	if (!object) return new Response("Not found", { status: 404 });
	return new Response(object.body, {
		headers: {
			"Content-Type": object.httpMetadata?.contentType ?? "image/png",
			"Cache-Control": "private, no-cache",
			"X-Content-Type-Options": "nosniff",
			"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
		},
	});
}
