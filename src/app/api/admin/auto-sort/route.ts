import { z } from "zod";
import { getDb } from "@/db";
import { getEnv } from "@/lib/cloudflare";
import { requireSessionUser } from "@/lib/api/auth";
import { isPrimaryAdmin } from "@/lib/auth/admin";
import { hasValidSessionMutationOrigin } from "@/lib/auth/origin";
import { isAutoSortEnabled, runAutoSortBatch, setAutoSortEnabled } from "@/lib/auto-sort/service";

const noStore = { "Cache-Control": "no-store" };

async function authorize(request: Request, mutation: boolean) {
	const env = getEnv();
	const auth = await requireSessionUser(env, request);
	if (auth.error) return { env, error: auth.error };
	if (!isPrimaryAdmin(auth.user)) return { env, error: Response.json({ error: "Forbidden" }, { status: 403 }) };
	if (mutation && !hasValidSessionMutationOrigin(request)) return { env, error: Response.json({ error: "Invalid origin" }, { status: 403 }) };
	return { env, error: null };
}

/** Whether automatic sorting is on for the installation. */
export async function GET(request: Request) {
	const access = await authorize(request, false);
	if (access.error) return access.error;
	return Response.json({ enabled: await isAutoSortEnabled(getDb(access.env)) }, { headers: noStore });
}

const putSchema = z.object({ enabled: z.boolean() });

/** Turns automatic sorting on or off for every mailbox. */
export async function PUT(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	const parsed = putSchema.safeParse(await request.json().catch(() => null));
	if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
	await setAutoSortEnabled(getDb(access.env), parsed.data.enabled);
	return Response.json({ enabled: parsed.data.enabled }, { headers: noStore });
}

const postSchema = z.object({ cursor: z.string().max(200).nullable().optional() });

/** Spam-checks and sorts one batch of existing inbox mail; the page calls again with `nextCursor`. */
export async function POST(request: Request) {
	const access = await authorize(request, true);
	if (access.error) return access.error;
	const parsed = postSchema.safeParse(await request.json().catch(() => ({})));
	if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
	return Response.json(await runAutoSortBatch(access.env, parsed.data.cursor ?? null), { headers: noStore });
}
