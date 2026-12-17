import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-template-brand-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { brand: join(root, "src/lib/compose/template-brand-utils.ts") },
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	logLevel: "silent",
});

test("only known text fields of a template brand are stored, capped at 300 characters", async () => {
	const { cleanTemplateBrand } = await import(pathToFileURL(join(outDir, "brand.mjs")).href);
	assert.deepEqual(cleanTemplateBrand({ name: "ADesign", color: "#c4069f", evil: "x", phone: 5, note: "a".repeat(400) }), { name: "ADesign", color: "#c4069f", note: "a".repeat(300) });
	assert.equal(cleanTemplateBrand({ evil: "x" }), null);
	assert.equal(cleanTemplateBrand(["x"]), null);
	assert.equal(cleanTemplateBrand(null), null);
});
