import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-mail-assistant-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { utils: join(root, "src/components/agent/mail-assistant-utils.ts") },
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

const { assistantLinkTarget } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);

test("email links from the chat open in the phone view", () => {
	assert.equal(assistantLinkTarget("/inbox/msg_abc123", "phone"), "/m/mail/msg_abc123");
	assert.equal(assistantLinkTarget("/archived/msg_abc123", "phone"), "/m/mail/msg_abc123");
	assert.equal(assistantLinkTarget("/spam/msg_x?x=1", "phone"), "/m/mail/msg_x");
});

test("email links from the chat open in the desktop view", () => {
	assert.equal(assistantLinkTarget("/inbox/msg_abc123", "desktop"), "/escritorio?id=msg_abc123");
	assert.equal(assistantLinkTarget("/sent/msg_abc123", "desktop"), "/escritorio?id=msg_abc123");
});

test("drafts, reviews and other links keep their own address", () => {
	assert.equal(assistantLinkTarget("/drafts/msg_abc", "phone"), null);
	assert.equal(assistantLinkTarget("/agent/review/abc", "desktop"), null);
	assert.equal(assistantLinkTarget("https://example.com/inbox/abc", "phone"), null);
	assert.equal(assistantLinkTarget("/inbox/../../x", "phone"), null);
});

test("the assistant can organize mail in bulk and create folders, only after approval", () => {
	const schema = readFileSync(join(root, "src/lib/agent/change-schema.ts"), "utf8");
	assert.match(schema, /create_folder: z\.object/);
	assert.match(schema, /organize_emails: z\.object/);
	const ui = readFileSync(join(root, "src/components/agent/utils.ts"), "utf8");
	assert.match(ui, /"create_folder", "organize_emails"\] as const/);
	const tools = readFileSync(join(root, "src/lib/agent/change-tools.ts"), "utf8");
	assert.match(tools, /asOf: Date\.now\(\)/);
});
