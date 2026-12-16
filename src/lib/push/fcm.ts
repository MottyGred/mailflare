import type { NewMessageNotification } from "@/lib/realtime/types";
import { buildFcmMessage, isStaleFcmError, parseFcmServiceAccount, type FcmServiceAccount } from "./fcm-utils";

/**
 * Android push through Firebase Cloud Messaging (HTTP v1), for the ADesign Mail
 * app. Configured with the `FCM_SERVICE_ACCOUNT` secret (the service account
 * JSON from Firebase); without it Android registrations are kept but nothing
 * is sent. Runs on Workers and Node with Web Crypto only.
 */
export function fcmConfig(env: CloudflareEnv): FcmServiceAccount | null {
	return parseFcmServiceAccount(env.FCM_SERVICE_ACCOUNT);
}

function base64Url(input: ArrayBuffer | Uint8Array | string): string {
	const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input instanceof Uint8Array ? input : new Uint8Array(input);
	let binary = "";
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function importPrivateKey(pem: string): Promise<CryptoKey> {
	const body = pem.replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
	const der = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
	return crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
}

/** Google accepts an access token for an hour; keep one per service account for 50 minutes. */
let cachedToken: { value: string; email: string; expiresAt: number } | null = null;

async function accessToken(account: FcmServiceAccount): Promise<string> {
	const now = Date.now();
	if (cachedToken && cachedToken.email === account.clientEmail && cachedToken.expiresAt > now) return cachedToken.value;
	const issued = Math.floor(now / 1000);
	const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
	const claims = base64Url(JSON.stringify({
		iss: account.clientEmail,
		scope: "https://www.googleapis.com/auth/firebase.messaging",
		aud: "https://oauth2.googleapis.com/token",
		iat: issued,
		exp: issued + 3600,
	}));
	const key = await importPrivateKey(account.privateKey);
	const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(`${header}.${claims}`));
	const response = await fetch("https://oauth2.googleapis.com/token", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${header}.${claims}.${base64Url(signature)}` }),
	});
	if (!response.ok) throw new Error(`FCM sign-in failed (${response.status})`);
	const { access_token: value } = (await response.json()) as { access_token: string };
	cachedToken = { value, email: account.clientEmail, expiresAt: now + 50 * 60 * 1000 };
	return value;
}

/**
 * Sends one new-message push to each Android device. Returns the ids of
 * registrations FCM says are gone, for the caller to delete.
 */
export async function sendFcmPush(
	env: CloudflareEnv,
	devices: Array<{ id: string; token: string; previews: boolean }>,
	message: NewMessageNotification,
): Promise<string[]> {
	if (devices.length === 0) return [];
	const account = fcmConfig(env);
	if (!account) {
		console.warn("Android push skipped: FCM_SERVICE_ACCOUNT is not set");
		return [];
	}
	let token: string;
	try {
		token = await accessToken(account);
	} catch (error) {
		console.error("Android push: the Firebase service account was refused. Check FCM_SERVICE_ACCOUNT.", error);
		return [];
	}
	const stale: string[] = [];
	const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(account.projectId)}/messages:send`;
	await Promise.allSettled(devices.map(async (device) => {
		const response = await fetch(url, {
			method: "POST",
			headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
			body: JSON.stringify(buildFcmMessage(device.token, device, message)),
		});
		if (response.ok) return;
		const body = await response.json().catch(() => null);
		if (isStaleFcmError(response.status, body)) stale.push(device.id);
		else console.warn(`FCM push failed (${response.status})`);
	}));
	return stale;
}
