import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-push-fcm-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { fcm: join(root, "src/lib/push/fcm.ts"), utils: join(root, "src/lib/push/fcm-utils.ts"), bridge: join(root, "src/components/native-app-bridge-utils.ts") },
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	alias: { "@": join(root, "src") },
	packages: "external",
	logLevel: "silent",
});

const { sendFcmPush } = await import(pathToFileURL(join(outDir, "fcm.mjs")).href);
const { buildFcmMessage, isFcmToken, isStaleFcmError, parseFcmServiceAccount } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
const { notificationTarget } = await import(pathToFileURL(join(outDir, "bridge.mjs")).href);

const payload = { type: "new_message", messageId: "msg_123", mailboxId: "mbx_123", from: "Ana <ana@example.test>", fromName: "Ana", subject: "Factura de diciembre" };
const fcmToken = `cAbC123:APA91b${"x".repeat(140)}`;

async function serviceAccount() {
	const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
	const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", pair.privateKey)).toString("base64");
	const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
	return { publicKey: pair.publicKey, json: JSON.stringify({ type: "service_account", project_id: "adesign-mail", client_email: "push@adesign-mail.iam.gserviceaccount.com", private_key: pem }) };
}

test("the Firebase service account is read from the downloaded JSON", async () => {
	const { json } = await serviceAccount();
	assert.equal(parseFcmServiceAccount(json)?.projectId, "adesign-mail");
	assert.equal(parseFcmServiceAccount(""), null);
	assert.equal(parseFcmServiceAccount("{not json"), null);
	assert.equal(parseFcmServiceAccount(JSON.stringify({ project_id: "x", client_email: "y" })), null);
});

test("FCM tokens are told apart from APNs tokens", () => {
	assert.equal(isFcmToken(fcmToken), true);
	assert.equal(isFcmToken("ab".repeat(32)), false);
	assert.equal(isFcmToken(`${fcmToken} ;`), false);
});

test("the notification shows the sender and the subject, or nothing when previews are off", () => {
	const shown = buildFcmMessage(fcmToken, { previews: true }, payload).message;
	assert.equal(shown.notification.title, "Ana <ana@example.test>");
	assert.equal(shown.notification.body, "Factura de diciembre");
	assert.equal(shown.data.url, "/inbox/msg_123");
	assert.equal(shown.android.notification.channel_id, "mail");
	const hidden = buildFcmMessage(fcmToken, { previews: false }, payload).message;
	assert.equal(hidden.notification.body, "Correo nuevo");
	assert.doesNotMatch(JSON.stringify(hidden.notification), /Factura|ana@/);
	assert.equal(buildFcmMessage(fcmToken, { previews: true }, { ...payload, subject: null }).message.notification.body, "(Sin asunto)");
});

test("only unregistered tokens are dropped", () => {
	assert.equal(isStaleFcmError(404, null), true);
	assert.equal(isStaleFcmError(400, { error: { details: [{ errorCode: "UNREGISTERED" }] } }), true);
	assert.equal(isStaleFcmError(400, { error: { details: [{ errorCode: "INVALID_ARGUMENT" }] } }), false);
	assert.equal(isStaleFcmError(503, null), false);
});

test("a notification tap only follows in-app addresses", () => {
	assert.equal(notificationTarget({ url: "/inbox/msg_1" }), "/inbox/msg_1");
	assert.equal(notificationTarget({ url: "//evil.example" }), null);
	assert.equal(notificationTarget({ url: "https://evil.example" }), null);
	assert.equal(notificationTarget(undefined), null);
});

test("sendFcmPush signs in with the service account, sends one message per phone and reports gone tokens", async () => {
	const { publicKey, json } = await serviceAccount();
	const calls = [];
	const realFetch = globalThis.fetch;
	globalThis.fetch = async (url, init) => {
		calls.push({ url: String(url), init });
		if (String(url) === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "ya29.token", expires_in: 3600 });
		const body = JSON.parse(init.body);
		if (body.message.token === "gone") return Response.json({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
		return Response.json({ name: "projects/adesign-mail/messages/1" });
	};
	try {
		const stale = await sendFcmPush({ FCM_SERVICE_ACCOUNT: json }, [{ id: "pdev_1", token: fcmToken, previews: true }, { id: "pdev_2", token: "gone", previews: true }], payload);
		assert.deepEqual(stale, ["pdev_2"]);
	} finally {
		globalThis.fetch = realFetch;
	}
	const [tokenCall, ...sends] = calls;
	const assertion = new URLSearchParams(tokenCall.init.body).get("assertion");
	const [header, claims, signature] = assertion.split(".");
	const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", publicKey, Buffer.from(signature, "base64url"), new TextEncoder().encode(`${header}.${claims}`));
	assert.equal(valid, true);
	assert.equal(JSON.parse(Buffer.from(claims, "base64url")).scope, "https://www.googleapis.com/auth/firebase.messaging");
	assert.equal(sends.length, 2);
	assert.equal(sends[0].url, "https://fcm.googleapis.com/v1/projects/adesign-mail/messages:send");
	assert.equal(sends[0].init.headers.authorization, "Bearer ya29.token");
});

test("without a service account nothing is sent", async () => {
	const realFetch = globalThis.fetch;
	globalThis.fetch = () => assert.fail("no request expected");
	try {
		assert.deepEqual(await sendFcmPush({}, [{ id: "pdev_1", token: fcmToken, previews: true }], payload), []);
	} finally {
		globalThis.fetch = realFetch;
	}
});

test("assetlinks.json lists only well-formed certificate fingerprints", async () => {
	const out = mkdtempSync(join(root, "node_modules", "mailflare-assetlinks-test-"));
	try {
		await build({ entryPoints: { links: join(root, "src/lib/mobile/asset-links-utils.ts") }, outdir: out, outExtension: { ".js": ".mjs" }, bundle: true, platform: "node", format: "esm", logLevel: "silent" });
		const { androidAssetLinks } = await import(pathToFileURL(join(out, "links.mjs")).href);
		const fingerprint = Array.from({ length: 32 }, () => "ab").join(":");
		assert.deepEqual(androidAssetLinks(undefined, undefined), []);
		assert.deepEqual(androidAssetLinks(undefined, "nonsense"), []);
		const [statement] = androidAssetLinks(undefined, ` ${fingerprint} , bad`);
		assert.equal(statement.target.package_name, "com.adesign.mail");
		assert.deepEqual(statement.target.sha256_cert_fingerprints, [fingerprint.toUpperCase()]);
	} finally {
		rmSync(out, { recursive: true, force: true });
	}
});
