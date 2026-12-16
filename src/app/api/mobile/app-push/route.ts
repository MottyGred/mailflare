import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { apiKeys, pushDevices } from "@/db/schema";
import { requireSessionUser } from "@/lib/api/auth";
import { getEnv } from "@/lib/cloudflare";
import { createDeviceKey } from "@/lib/auth/device-keys";
import { readJsonBody } from "@/lib/http/request";
import { isFcmToken } from "@/lib/push/fcm-utils";
import { canDeliverTo, registerPushDevice } from "@/lib/push/native";

/**
 * Push registration for the ADesign Mail app (mobile/), which shows the web
 * app in a native window and so is signed in with the session cookie, not a
 * device key. Android sends its FCM token, iOS its APNs token. Each phone gets
 * a device key of its own (listed under Settings > Security, where revoking it
 * stops the pushes); signing in again on the same phone reuses it.
 */
const APP_ID = "com.adesign.mail";

const registrationSchema = z.object({
	platform: z.enum(["android", "ios"]),
	token: z.string().min(32).max(4096),
	deviceName: z.string().trim().min(1).max(60).default("Teléfono"),
	previews: z.boolean().default(true),
	environment: z.enum(["production", "sandbox"]).default("production"),
});

const removalSchema = z.object({ token: z.string().min(32).max(4096) });

function pushPlatform(platform: "android" | "ios") {
	return platform === "android" ? "fcm" as const : "apns" as const;
}

function validToken(platform: "android" | "ios", token: string) {
	return platform === "android" ? isFcmToken(token) : /^[0-9a-fA-F]{32,200}$/.test(token);
}

export async function PUT(request: Request) {
	const env = getEnv();
	const { user, error } = await requireSessionUser(env, request);
	if (error) return error;
	const parsed = registrationSchema.safeParse(await readJsonBody(request, 8 * 1024).catch(() => null));
	if (!parsed.success || !validToken(parsed.data.platform, parsed.data.token)) {
		return NextResponse.json({ error: "Invalid registration" }, { status: 400 });
	}
	const { platform, deviceName, previews, environment } = parsed.data;
	const kind = pushPlatform(platform);
	const token = kind === "apns" ? parsed.data.token.toLowerCase() : parsed.data.token;
	const db = getDb(env);
	const existing = await db
		.select({ apiKeyId: pushDevices.apiKeyId })
		.from(pushDevices)
		.where(and(eq(pushDevices.platform, kind), eq(pushDevices.token, token), eq(pushDevices.userId, user.id)))
		.limit(1);
	const apiKeyId = existing[0]?.apiKeyId ?? (await createDeviceKey(env, user.id, `ADesign Mail · ${deviceName}`)).id;
	await registerPushDevice(env, user.id, apiKeyId, { platform: kind, token, environment, topic: APP_ID, publicKey: null, previews, clientRef: null });
	return NextResponse.json({ ok: true, deliverable: canDeliverTo(env, token, kind) });
}

/**
 * Called by the app when it lands signed out, so the phone stops receiving the
 * previous account's mail. Knowing the token is enough: it only ever removes
 * that phone's registrations and the device keys made for them.
 */
export async function DELETE(request: Request) {
	const env = getEnv();
	const parsed = removalSchema.safeParse(await readJsonBody(request, 8 * 1024).catch(() => null));
	if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
	const db = getDb(env);
	const rows = await db
		.select({ apiKeyId: pushDevices.apiKeyId })
		.from(pushDevices)
		.where(and(inArray(pushDevices.platform, ["fcm", "apns"]), inArray(pushDevices.token, [parsed.data.token, parsed.data.token.toLowerCase()]), eq(pushDevices.topic, APP_ID)));
	const keyIds = [...new Set(rows.map((row) => row.apiKeyId))];
	// Removing the key cascades to its registration.
	if (keyIds.length) await db.delete(apiKeys).where(and(inArray(apiKeys.id, keyIds), eq(apiKeys.kind, "device")));
	return NextResponse.json({ ok: true, removed: keyIds.length });
}
