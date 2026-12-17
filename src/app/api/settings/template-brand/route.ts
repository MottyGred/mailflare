import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { requireSessionUser } from "@/lib/api/auth";
import { getEnv } from "@/lib/cloudflare";
import { cleanTemplateBrand, listTemplateBrands, saveTemplateBrand } from "@/lib/compose/template-brand";
import { listAccessibleMailboxIds } from "@/lib/mailboxes/access";

/** The signed-in user's template brands, by mailbox id, so every device shows the same. */
export async function GET(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;
	return NextResponse.json({ brands: await listTemplateBrands(env, auth.user.id) });
}

/** Saves the brand of one mailbox the user can reach: `{ mailboxId, brand }`. */
export async function PUT(request: Request) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return auth.error;
	const body = (await request.json().catch(() => null)) as { mailboxId?: unknown; brand?: unknown } | null;
	const mailboxId = typeof body?.mailboxId === "string" ? body.mailboxId : "";
	const brand = cleanTemplateBrand(body?.brand);
	if (!mailboxId || !brand) return NextResponse.json({ error: "mailboxId and brand are required" }, { status: 400 });
	const accessible = await listAccessibleMailboxIds(getDb(env), auth.user);
	if (!accessible.includes(mailboxId)) return NextResponse.json({ error: "Mailbox not found" }, { status: 404 });
	await saveTemplateBrand(env, auth.user.id, mailboxId, brand);
	return NextResponse.json({ ok: true });
}
