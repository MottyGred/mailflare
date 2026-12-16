import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-pro-templates-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { utils: join(root, "src/components/compose/pro-templates-utils.ts") },
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	logLevel: "silent",
});

const { PRO_TEMPLATE_IDS, defaultBrand, parseStoredBrand, renderProTemplate, safeColor, safeLogoUrl, websiteHref } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);

const brand = { name: "ADesign", color: "#1994d2", logoUrl: "", phone: "809-000-0000", address: "Santo Domingo", website: "adesign.do", note: "Confidencial" };

test("every layout has a header, a body and a footer with the brand", () => {
	for (const id of PRO_TEMPLATE_IDS) {
		const html = renderProTemplate(id, brand);
		assert.match(html, /^<table role="presentation"/, id);
		assert.match(html, /ADesign/, id);
		assert.match(html, /Hola \[Nombre\],/, id);
		assert.match(html, /809-000-0000/, id);
		assert.match(html, /href="https:\/\/adesign\.do\/"/, id);
		assert.match(html, /Confidencial/, id);
		assert.doesNotMatch(html, /<script|class=|javascript:/i, id);
	}
});

test("brand values cannot break out of the HTML", () => {
	const html = renderProTemplate("classic", { ...brand, name: '<img src=x onerror=alert(1)>"', color: "red;background:url(x)", logoUrl: "javascript:alert(1)", website: "javascript:alert(1)" });
	assert.doesNotMatch(html, /<img src=x/);
	assert.doesNotMatch(html, /javascript:/);
	assert.match(html, /#c4069f/);
	assert.equal(safeColor("#ABCDEF"), "#abcdef");
	assert.equal(safeLogoUrl("http://x.do/logo.png"), "");
	assert.equal(safeLogoUrl("https://x.do/logo.png"), "https://x.do/logo.png");
	assert.equal(websiteHref("www.raiz.do"), "https://www.raiz.do/");
	assert.equal(websiteHref("ftp://x"), "");
});

test("a logo replaces the name in the header", () => {
	const html = renderProTemplate("band", { ...brand, logoUrl: "https://adesign.do/logo.png" });
	assert.match(html, /<img src="https:\/\/adesign\.do\/logo\.png" alt="ADesign"/);
});

test("the saved brand is read over the mailbox defaults", () => {
	const fallback = defaultBrand({ displayName: "Raíz", hostname: "raiz.do" });
	assert.equal(fallback.website, "www.raiz.do");
	assert.deepEqual(parseStoredBrand(null, fallback), fallback);
	assert.deepEqual(parseStoredBrand("nope", fallback), fallback);
	const stored = parseStoredBrand(JSON.stringify({ phone: "809", color: "bad", extra: 1, name: 5 }), fallback);
	assert.equal(stored.phone, "809");
	assert.equal(stored.name, "Raíz");
	assert.equal(stored.color, "#c4069f");
	assert.equal("extra" in stored, false);
});
