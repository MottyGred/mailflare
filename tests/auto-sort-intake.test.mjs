import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-auto-sort-intake-test-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { processInboundMessage } from "./src/lib/email/inbound.ts";
			export { getDb } from "./src/db/index.ts";
			export { runAutoSortBatch, setAutoSortEnabled, isAutoSortEnabled } from "./src/lib/auto-sort/service.ts";
		`,
		resolveDir: root,
		sourcefile: "auto-sort-intake-entry.ts",
	},
	outfile: join(directory, "entry.mjs"),
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node24",
	tsconfig: join(root, "tsconfig.json"),
	packages: "external",
	alias: { "next/headers": "next/headers.js", "next/server": "next/server.js", "cloudflare:workers": "./server/runtime/cloudflare-workers.ts" },
	logLevel: "silent",
});
const m = await import(pathToFileURL(join(directory, "entry.mjs")).href);

function mime(from, extraHeaders = "", body = "hi there") {
	return `From: ${from}\r\nTo: me@one.test\r\nSubject: Hello\r\nMessage-ID: <${Math.random().toString(36).slice(2)}@x.test>\r\nDate: Thu, 19 Nov 2026 10:00:00 +0000\r\n${extraHeaders}Content-Type: text/plain\r\n\r\n${body}\r\n`;
}

async function fixture(t) {
	const database = new m.SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await m.applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec(`
		INSERT INTO users (id, email, password_hash, name, role, is_primary_admin, created_at) VALUES ('admin', 'owner@one.test', 'hash', 'Owner', 'admin', 1, 1);
		INSERT INTO domains (id, user_id, hostname, zone_id, status, created_at) VALUES ('one', 'admin', 'one.test', 'zone-one', 'active', 1);
		INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES ('box', 'admin', 'one', 'me', 1);
	`);
	const objects = new Map();
	const env = {
		DB: database,
		MAILFLARE_RUNTIME: "node",
		BUCKET: { get: async (key) => (objects.has(key) ? { arrayBuffer: async () => objects.get(key) } : null), put: async () => {}, delete: async (key) => { objects.delete(key); } },
	};
	globalThis.__mailflareNodeEnv = env;
	t.after(() => { delete globalThis.__mailflareNodeEnv; });
	const sent = [];
	env.REALTIME = { getByName: (user) => ({ fetch: async (_url, init) => { sent.push({ user, body: JSON.parse(init.body) }); return new Response(null, { status: 204 }); } }) };
	let n = 0;
	const deliver = async (from, headers = "") => {
		const key = `raw/${++n}`;
		objects.set(key, new TextEncoder().encode(mime(from, headers)).buffer);
		await m.processInboundMessage(env, { from: "bounce@x.test", to: "me@one.test", rawR2Key: key });
		return database.db.prepare("SELECT m.status, f.name AS folder FROM messages m LEFT JOIN folders f ON f.id = m.folder_id WHERE m.raw_r2_key = ?").get(key);
	};
	return { env, deliver, raw: database.db, sent, objects };
}

const UNSUB = "List-Unsubscribe: <https://acme.com/u>\r\n";

test("auto-sort is off until an admin turns it on", async (t) => {
	const { env, deliver } = await fixture(t);
	const quiet = console.info; console.info = () => {};
	t.after(() => { console.info = quiet; });
	assert.equal(await m.isAutoSortEnabled(m.getDb(env)), false);
	assert.deepEqual({ ...await deliver("News <news@acme.com>", UNSUB) }, { status: "received", folder: null });
});

test("received mail is filed into Promociones, Redes sociales and Notificaciones; people stay in the inbox", async (t) => {
	const { env, deliver, raw, sent } = await fixture(t);
	const quiet = console.info; console.info = () => {};
	t.after(() => { console.info = quiet; });
	await m.setAutoSortEnabled(m.getDb(env), true);
	raw.exec("INSERT INTO folders (id, user_id, mailbox_id, name, color, created_at) VALUES ('existing', 'admin', 'box', 'Notificaciones', '#000000', 1)");
	assert.equal((await deliver("News <news@acme.com>", UNSUB)).folder, "Promociones");
	assert.equal((await deliver("LinkedIn <updates@linkedin.com>", UNSUB)).folder, "Redes sociales");
	sent.length = 0;
	assert.equal((await deliver("GitHub <notifications@github.com>")).folder, "Notificaciones");
	assert.deepEqual(sent.map((entry) => entry.body.type), ["new_message"]);
	assert.equal(raw.prepare("SELECT folder_id FROM messages WHERE from_addr LIKE '%github.com%'").get().folder_id, "existing");
	assert.deepEqual({ ...await deliver("Friend <friend@x.test>") }, { status: "received", folder: null });
	assert.deepEqual({ ...await deliver("Me <owner@one.test>", UNSUB) }, { status: "received", folder: null });
	assert.equal(raw.prepare("SELECT count(*) AS n FROM folders WHERE mailbox_id = 'box'").get().n, 3);
});

test("existing inbox mail is spam-checked when never analysed, then sorted", async (t) => {
	const { env, deliver, raw } = await fixture(t);
	const quiet = console.info; console.info = () => {};
	t.after(() => { console.info = quiet; });
	await deliver("News <news@acme.com>", UNSUB);
	await deliver("LinkedIn <updates@linkedin.com>", UNSUB);
	await deliver("Friend <friend@x.test>");
	// Imported mail never went through the filter.
	raw.exec("UPDATE messages SET spam_analyzed_at = NULL, spam_score = NULL, spam_verdict = NULL");
	await m.setAutoSortEnabled(m.getDb(env), true);
	const result = await m.runAutoSortBatch(env, null);
	assert.equal(result.scanned, 3);
	assert.deepEqual(result.moved, { promotions: 1, social: 1, notifications: 0 });
	assert.equal(result.nextCursor, null);
	assert.equal(raw.prepare("SELECT count(*) AS n FROM messages WHERE spam_analyzed_at IS NULL").get().n, 0);
	assert.equal(raw.prepare("SELECT count(*) AS n FROM messages WHERE folder_id IS NULL AND status = 'received'").get().n, 1);
	// A second run finds nothing more to move.
	assert.deepEqual((await m.runAutoSortBatch(env, null)).moved, { promotions: 0, social: 0, notifications: 0 });
});
