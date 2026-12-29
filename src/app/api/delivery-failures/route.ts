import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { requireSessionUser } from "@/lib/api/auth";
import { getEnv } from "@/lib/cloudflare";
import { listDeliveryFailures } from "@/lib/delivery/failures";
import { listAccessibleMailboxIds } from "@/lib/mailboxes/access";

const MAX_IDS = 200;

/** Which of `?ids=a,b` could not be delivered, and why: `{ failures: { [messageId]: [{ recipient, reason, detail }] } }`. */
export async function GET(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;
	const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean))].slice(0, MAX_IDS);
	if (!ids.length) return NextResponse.json({ failures: {} });
	const db = getDb(env);
	return NextResponse.json({ failures: await listDeliveryFailures(db, ids, await listAccessibleMailboxIds(db, auth.user)) });
}
