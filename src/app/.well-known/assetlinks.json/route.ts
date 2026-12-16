import { NextResponse } from "next/server";
import { getEnv } from "@/lib/cloudflare";
import { androidAssetLinks } from "@/lib/mobile/asset-links-utils";

/**
 * Android App Links: lets the ADesign Mail app (mobile/) open links to this
 * site. Lists the app's signing certificates from `ANDROID_APP_CERT_SHA256`;
 * empty (so Android opens links in the browser) until that is set.
 */
export function GET() {
	const env = getEnv();
	return NextResponse.json(androidAssetLinks(env.ANDROID_APP_PACKAGE, env.ANDROID_APP_CERT_SHA256), {
		headers: { "cache-control": "public, max-age=3600" },
	});
}

export const dynamic = "force-dynamic";
