import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "tests", ".tmp-routing-status-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { utils: join(root, "src/lib/domains/utils.ts") },
	outdir: outDir,
	bundle: true,
	format: "esm",
	platform: "node",
	logLevel: "silent",
});
const { refreshedRoutingStatus } = await import(pathToFileURL(join(outDir, "utils.js")).href);

test("a stale routing status is replaced by the live one", () => {
	assert.equal(refreshedRoutingStatus("misconfigured/locked", "ready"), "ready");
	assert.equal(refreshedRoutingStatus(null, "ready"), "ready");
});

test("nothing changes when the status matches or the live read is empty", () => {
	assert.equal(refreshedRoutingStatus("ready", "ready"), null);
	assert.equal(refreshedRoutingStatus("ready", undefined), null);
	assert.equal(refreshedRoutingStatus("ready", ""), null);
});

test("manual and external domains keep their markers", () => {
	assert.equal(refreshedRoutingStatus("manual", "ready"), null);
	assert.equal(refreshedRoutingStatus("external", "ready"), null);
});

test("a fresh DNS check stores the live routing status", () => {
	const source = readFileSync(join(root, "src/lib/domains/dns-view.ts"), "utf8");
	assert.match(source, /storeRoutingStatus\(env, domain, dns\.routing\.status\)/);
});
