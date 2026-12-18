import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-external-cf-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

async function bundle(entry, outfile) {
	await build({ entryPoints: [join(root, entry)], outfile: join(outDir, outfile), bundle: true, platform: "node", format: "esm", target: "node22", logLevel: "silent", tsconfig: join(root, "tsconfig.json") });
	return import(pathToFileURL(join(outDir, outfile)).href);
}

const {
	emailSendingBody,
	externalCloudflareEnv,
	parseExternalCloudflareInput,
	relayUploadMetadata,
	RELAY_WORKER_NAME,
	sendingAddress,
	sentMessageId,
} = await bundle("src/lib/domains/external-cloudflare-utils.ts", "utils.mjs");
const { isMailProvider } = await bundle("src/lib/mail-connectors/providers.ts", "providers.mjs");

const account = "6759519db518f8a73cb721f6765a0b6d";

test("the input is checked and trimmed", () => {
	const ok = parseExternalCloudflareInput({ hostname: " SkyAeroCenter.com. ", accountId: account.toUpperCase(), token: "Bearer abcdefghijklmnopqrstuvwxyz" });
	assert.deepEqual(ok, { ok: true, value: { hostname: "skyaerocenter.com", accountId: account, token: "abcdefghijklmnopqrstuvwxyz", replaceMx: false } });
	assert.equal(parseExternalCloudflareInput({ hostname: "nodot", accountId: account, token: "x".repeat(30) }).ok, false);
	assert.equal(parseExternalCloudflareInput({ hostname: "a.com", accountId: "123", token: "x".repeat(30) }).ok, false);
	assert.equal(parseExternalCloudflareInput({ hostname: "a.com", accountId: account, token: "short" }).ok, false);
	assert.equal(parseExternalCloudflareInput(null).ok, false);
});

test("the other account's env uses its token and the relay as the email Worker", () => {
	const env = externalCloudflareEnv({ CF_TOKEN: "mine", CF_API_KEY: "k", CF_EMAIL: "e", DB: "db" }, "theirs");
	assert.equal(env.CF_TOKEN, "theirs");
	assert.equal(env.CF_API_KEY, undefined);
	assert.equal(env.CF_EMAIL, undefined);
	assert.equal(env.CF_EMAIL_WORKER_NAME, RELAY_WORKER_NAME);
	assert.equal(env.DB, "db");
});

test("the relay gets the app address and the secret as secrets", () => {
	const metadata = relayUploadMetadata("https://mail.example.com/", "s3cret");
	assert.equal(metadata.main_module, "relay.js");
	assert.deepEqual(metadata.bindings, [
		{ type: "secret_text", name: "MAILFLARE_URL", text: "https://mail.example.com" },
		{ type: "secret_text", name: "INBOUND_WEBHOOK_SECRET", text: "s3cret" },
	]);
});

test("addresses with a display name travel as objects", () => {
	assert.equal(sendingAddress("a@b.com"), "a@b.com");
	assert.equal(sendingAddress("<a@b.com>"), "a@b.com");
	assert.deepEqual(sendingAddress("\"Soporte, Sky\" <soporte@sky.com>"), { address: "soporte@sky.com", name: "Soporte, Sky" });
	assert.deepEqual(sendingAddress("José Pérez <j@sky.com>"), { address: "j@sky.com", name: "José Pérez" });
});

test("the REST body moves Reply-To out of the headers and drops our Message-ID", () => {
	const body = emailSendingBody({
		from: "Sky <soporte@sky.com>",
		to: ["x@y.com"],
		cc: [],
		subject: "Hola",
		html: "<p>Hola</p>",
		text: "Hola",
		headers: { "Message-ID": "<1@sky.com>", "Reply-To": "help@sky.com", "In-Reply-To": "<0@y.com>" },
		attachments: [{ filename: "a.png", type: "image/png", content: "AAAA", disposition: "inline", contentId: "logo" }],
	});
	assert.deepEqual(body, {
		from: { address: "soporte@sky.com", name: "Sky" },
		to: ["x@y.com"],
		reply_to: "help@sky.com",
		subject: "Hola",
		text: "Hola",
		html: "<p>Hola</p>",
		headers: { "In-Reply-To": "<0@y.com>" },
		attachments: [{ filename: "a.png", type: "image/png", content: "AAAA", disposition: "inline", content_id: "logo" }],
	});
});

test("Cloudflare's Message-ID is kept in angle brackets", () => {
	assert.equal(sentMessageId({ result: { message_id: "<abc@sky.com>" } }), "<abc@sky.com>");
	assert.equal(sentMessageId({ result: { message_id: "abc@sky.com" } }), "<abc@sky.com>");
	assert.equal(sentMessageId(null), null);
});

test("cloudflare-account is a sending provider, not a receiving one", () => {
	assert.equal(isMailProvider("cloudflare-account", "sending"), true);
	assert.equal(isMailProvider("cloudflare-account", "receiving"), false);
});

test("the relay copy the app uploads matches deploy/cloudflare-email-relay", () => {
	execFileSync(process.execPath, [join(root, "scripts/generate-relay-script.mjs"), "--check"], { stdio: "pipe" });
});
