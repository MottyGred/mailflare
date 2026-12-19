import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

// Admin MCP tools that let another Claude set up mail for a client: mailboxes without "use all domains", aliases and
// Cloudflare SMTP tokens. Cloudflare is mocked; nothing leaves the process.
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(root, "node_modules", "mailflare-mcp-setup-test-"));
after(() => rmSync(directory, { recursive: true, force: true }));
await build({
	stdin: {
		contents: `
			export { SqliteDatabase } from "./server/runtime/sqlite-database.ts";
			export { applyMigrations } from "./server/runtime/migrate.ts";
			export { getDb } from "./src/db/index.ts";
			export { generateApiKey } from "./src/lib/api-keys.ts";
			export { registerAdminMcpTools } from "./src/lib/mcp/admin-tools.ts";
			export { resolveInboundAddress } from "./src/lib/email/routing.ts";
			export * from "./src/lib/smtp/cloudflare-smtp-utils.ts";
		`,
		resolveDir: root,
		sourcefile: "mcp-setup-test-entry.ts",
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
const lib = await import(pathToFileURL(join(directory, "entry.mjs")).href);
const { SqliteDatabase, applyMigrations, getDb, generateApiKey, registerAdminMcpTools, resolveInboundAddress } = lib;
const key = await generateApiKey();
const ZONE = "a".repeat(32);
const ACCOUNT = "b".repeat(32);

async function fixture(t, { canCreateTokens = true } = {}) {
	const database = new SqliteDatabase(":memory:");
	t.after(() => database.db.close());
	await applyMigrations(database, join(root, "drizzle/migrations"));
	database.db.exec(`
		INSERT INTO users (id, email, password_hash, name, role, is_primary_admin, created_at) VALUES
			('admin', 'owner@one.test', 'hash', 'Owner', 'admin', 1, 1),
			('other', 'owner@foreign.test', 'hash', 'Other', 'admin', 0, 1);
		INSERT INTO domains (id, user_id, hostname, zone_id, status, sending_provider, created_at) VALUES
			('one', 'admin', 'one.test', '${ZONE}', 'active', 'cloudflare', 1),
			('two', 'admin', 'two.test', 'zone-two', 'active', 'cloudflare', 1),
			('foreign', 'other', 'foreign.test', 'zone-foreign', 'active', 'cloudflare', 1);
		INSERT INTO license_settings (id, instance_id, plan, state, features, updated_at)
			VALUES ('default', 'test-instance', 'team', 'active', '[]', 1);
	`);
	database.db.prepare("INSERT INTO api_keys (id, user_id, name, prefix, key_hash, key_sha256, scopes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
		.run("key", "admin", "Test", key.prefix, key.hash, key.sha256, '["domains","mailboxes","accounts"]', 1);
	const env = { DB: database, CF_TOKEN: "test-only", MAILFLARE_RUNTIME: "node" };
	globalThis.__mailflareNodeEnv = env;
	t.after(() => { delete globalThis.__mailflareNodeEnv; });
	const rules = [];
	const tokens = new Map();
	const calls = [];
	t.mock.method(globalThis, "fetch", async (url, init = {}) => {
		const parsed = new URL(url);
		assert.equal(parsed.origin, "https://api.cloudflare.com", "tests must never contact a real service");
		const path = parsed.pathname.replace("/client/v4", "");
		const method = init.method ?? "GET";
		const body = init.body ? JSON.parse(init.body) : null;
		calls.push({ method, path, body });
		const rule = path.match(/^\/zones\/([^/]+)\/email\/routing\/rules(?:\/([^/]+))?$/);
		if (rule) {
			const [, zoneId, ruleId] = rule;
			if (method === "GET") return Response.json({ success: true, result: rules.filter((item) => item.zoneId === zoneId) });
			if (method === "POST") { const created = { ...body, id: `r${rules.length + 1}`, zoneId }; rules.push(created); return Response.json({ success: true, result: created }); }
			if (method === "DELETE") { rules.splice(rules.findIndex((item) => item.id === ruleId), 1); return Response.json({ success: true, result: null }); }
		}
		if (path === `/zones/${ZONE}`) return Response.json({ success: true, result: { id: ZONE, name: "one.test", account: { id: ACCOUNT } } });
		if (!canCreateTokens && path.startsWith(`/accounts/${ACCOUNT}/tokens`)) return Response.json({ success: false, errors: [{ code: 9109, message: "Unauthorized to access requested resource" }] }, { status: 403 });
		if (path === `/accounts/${ACCOUNT}/tokens/permission_groups`) return Response.json({ success: true, result: [
			{ id: "pg-read", name: "Email Sending Read", scopes: ["com.cloudflare.api.account"] },
			{ id: "pg-write", name: "Email Sending Write", scopes: ["com.cloudflare.api.account"] },
		] });
		if (path === `/accounts/${ACCOUNT}/tokens` && method === "POST") {
			const id = `tok${tokens.size + 1}`;
			tokens.set(id, body);
			return Response.json({ success: true, result: { id, name: body.name, value: `secret-${id}`, expires_on: body.expires_on ?? null } });
		}
		const tokenPath = path.match(new RegExp(`^/accounts/${ACCOUNT}/tokens/([^/]+)$`));
		if (tokenPath && method === "DELETE") { tokens.delete(tokenPath[1]); return Response.json({ success: true, result: { id: tokenPath[1] } }); }
		throw new Error(`Unexpected Cloudflare call ${method} ${path}`);
	});
	const handlers = new Map();
	const principal = { scopes: ["domains", "mailboxes", "accounts"], user: { id: "admin", role: "admin", isPrimaryAdmin: true, canManageDomains: true } };
	registerAdminMcpTools({ registerTool: (name, _schema, handler) => handlers.set(name, handler) }, principal, "https://mailflare.test", `Bearer ${key.fullKey}`, env);
	const call = async (tool, args) => {
		const output = await handlers.get(tool)(args);
		return { isError: output.isError, body: JSON.parse(output.content[0].text) };
	};
	return { database, env, db: getDb(env), call, rules, tokens, calls, handlers };
}

test("pure helpers pick the write group and scope the token to one account", () => {
	assert.equal(lib.pickEmailSendingPermissionGroup([{ id: "r", name: "Email Sending Read" }, { id: "w", name: "Email Sending Write" }]).id, "w");
	assert.equal(lib.pickEmailSendingPermissionGroup([{ id: "e", name: "Email Sending Edit" }]).id, "e");
	assert.equal(lib.pickEmailSendingPermissionGroup([{ id: "x", name: "Email Routing Rules Write" }]), null);
	assert.deepEqual(lib.smtpTokenRequest("SMTP app", ACCOUNT, "w", null), {
		name: "SMTP app",
		policies: [{ effect: "allow", permission_groups: [{ id: "w" }], resources: { [`com.cloudflare.api.account.${ACCOUNT}`]: "*" } }],
	});
	assert.equal(lib.smtpTokenName(undefined, "one.test"), "SMTP one.test");
	assert.equal(lib.smtpTokenName("bad\nname", "one.test"), null);
	assert.equal(lib.smtpTokenExpiry(0), null);
	assert.equal(lib.smtpTokenExpiry(1.5), undefined);
	assert.equal(lib.smtpTokenExpiry(30, new Date("2026-01-01T00:00:00Z")), "2026-01-31T00:00:00Z");
	assert.equal(lib.CLOUDFLARE_SMTP.port, 465);
	assert.equal(lib.CLOUDFLARE_SMTP.username, "api_token");
});

test("a client mailbox can skip other domains, and aliases are added and removed with their routing rules", async (t) => {
	const f = await fixture(t);
	const created = await f.call("manage_mailboxes", { action: "create", data: { domainId: "one", localPart: "ventas", useAllDomains: false } });
	assert.equal(created.isError, false, JSON.stringify(created.body));
	const mailboxId = created.body.data.id;
	assert.deepEqual(f.rules.map((rule) => rule.matchers[0].value), ["ventas@one.test"]);
	assert.equal(await resolveInboundAddress(f.db, "ventas@two.test"), null);

	const added = await f.call("manage_mailboxes", { action: "add_alias", id: mailboxId, data: { domainId: "one", localPart: "Info" } });
	assert.equal(added.isError, false, JSON.stringify(added.body));
	assert.equal(added.body.address, "info@one.test");
	assert.equal((await resolveInboundAddress(f.db, "info@one.test")).mailbox.mailboxId, mailboxId);
	assert.deepEqual(f.rules.map((rule) => rule.matchers[0].value).sort(), ["info@one.test", "ventas@one.test"]);

	assert.equal((await f.call("manage_mailboxes", { action: "add_alias", id: mailboxId, data: { domainId: "one", localPart: "i.n.f.o" } })).body.status, 409);
	assert.equal((await f.call("manage_mailboxes", { action: "add_alias", id: mailboxId, data: { domainId: "one", localPart: "ventas" } })).body.status, 409);
	assert.equal((await f.call("manage_mailboxes", { action: "add_alias", id: mailboxId, data: { domainId: "foreign", localPart: "x" } })).body.status, 404);

	const listed = await f.call("manage_mailboxes", { action: "aliases", id: mailboxId });
	assert.deepEqual(listed.body.aliases.map((alias) => alias.address), ["info@one.test"]);
	const removed = await f.call("manage_mailboxes", { action: "remove_alias", id: mailboxId, data: { aliasId: listed.body.aliases[0].id } });
	assert.equal(removed.isError, false);
	assert.equal(await resolveInboundAddress(f.db, "info@one.test"), null);
	assert.deepEqual(f.rules.map((rule) => rule.matchers[0].value), ["ventas@one.test"]);
});

test("omitting useAllDomains keeps the documented default", async (t) => {
	const f = await fixture(t);
	const created = await f.call("manage_mailboxes", { action: "create", data: { domainId: "one", localPart: "team" } });
	assert.equal(created.isError, false);
	assert.deepEqual(f.rules.map((rule) => rule.matchers[0].value).sort(), ["team@one.test", "team@two.test"]);
});

test("SMTP: settings, a one-time password from an Email Sending-only token, list and revoke", async (t) => {
	const f = await fixture(t);
	const settings = await f.call("manage_smtp", { action: "settings", id: "one" });
	assert.equal(settings.isError, false, JSON.stringify(settings.body));
	assert.equal(settings.body.host, "smtp.mx.cloudflare.net");
	assert.equal(settings.body.accountId, ACCOUNT);

	const created = await f.call("manage_smtp", { action: "create", id: "one", data: { name: "SMTP ERP" } });
	assert.equal(created.isError, false, JSON.stringify(created.body));
	assert.equal(created.body.password, "secret-tok1");
	assert.equal(created.body.settings.username, "api_token");
	assert.deepEqual(f.tokens.get("tok1").policies[0].permission_groups, [{ id: "pg-write" }]);
	const stored = f.database.db.prepare("SELECT data FROM plugin_records WHERE plugin_id = 'core-smtp-tokens'").get();
	assert.equal(stored.data.includes("secret-tok1"), false, "the password is never stored");

	assert.deepEqual((await f.call("manage_smtp", { action: "list", id: "one" })).body.tokens.map((token) => token.name), ["SMTP ERP"]);
	assert.equal((await f.call("manage_smtp", { action: "revoke", id: "two", data: { tokenId: "tok1" } })).isError, true, "another domain cannot revoke it");
	assert.equal((await f.call("manage_smtp", { action: "revoke", id: "one", data: { tokenId: "tok1" } })).isError, false);
	assert.equal(f.tokens.size, 0);
	assert.deepEqual((await f.call("manage_smtp", { action: "list", id: "one" })).body.tokens, []);
	assert.equal((await f.call("manage_smtp", { action: "settings", id: "foreign" })).body.status, 404);
});

test("SMTP: without permission to create tokens the admin gets the manual steps", async (t) => {
	const f = await fixture(t, { canCreateTokens: false });
	const created = await f.call("manage_smtp", { action: "create", id: "one" });
	assert.equal(created.isError, true);
	assert.equal(created.body.status, 403);
	assert.match(created.body.error, /Account API Tokens/);
	assert.ok(created.body.manualSteps.some((step) => step.includes(ACCOUNT)));
});
