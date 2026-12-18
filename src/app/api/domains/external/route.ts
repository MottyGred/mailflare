import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { requireUser } from "@/lib/auth/cookies";
import { canManageDomains } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { getDomainProvisioningError } from "@/lib/domains/errors";
import { connectExternalCloudflareDomain, ExternalCloudflareError } from "@/lib/domains/external-cloudflare";
import { parseExternalCloudflareInput } from "@/lib/domains/external-cloudflare-utils";
import { isPublicHttps } from "@/lib/domains/public-origin";

export const dynamic = "force-dynamic";

/**
 * Adds a domain whose zone is in another Cloudflare account: `{ hostname, accountId, token, replaceMx }`.
 * See `src/lib/domains/external-cloudflare-utils.ts`.
 */
export async function POST(request: Request) {
	const env = getEnv();
	const user = await requireUser(env, request);
	if (!canManageDomains(user)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
	if (!hasValidSessionMutationOrigin(request)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
	const parsed = parseExternalCloudflareInput(await request.json().catch(() => null));
	if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
	// The relay calls back the address the admin is using, which must be reachable from Cloudflare.
	const origin = new URL(request.url).origin;
	if (!isPublicHttps(origin)) return NextResponse.json({ error: "Open MailDesign at its public https address to add this domain" }, { status: 400 });
	try {
		return NextResponse.json(await connectExternalCloudflareDomain(env, user.id, parsed.value, origin));
	} catch (error) {
		if (error instanceof ExternalCloudflareError) return NextResponse.json({ error: error.message }, { status: error.status });
		const failure = getDomainProvisioningError(error, "Failed to connect the domain");
		return NextResponse.json({ error: failure.message, code: failure.code }, { status: failure.status });
	}
}
