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

const { PRO_TEMPLATE_IDS, brandLogoUrls, defaultBrand, isTemplateImage, gradientSteps, iconOrigin, parseStoredBrand, renderProTemplate, safeColor, safeLogoUrl, websiteHref } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);

const brand = { name: "ADesign", person: "Anthony Espinal", tagline: "Software a medida", color: "#1994d2", color2: "#755bcf", email: "hola@adesign.do", logoUrl: "", footerLogoUrl: "", phone: "809-000-0000", address: "Santo Domingo", website: "adesign.do", note: "Confidencial" };

test("every layout has a header, a body and a footer with the brand", () => {
	for (const id of PRO_TEMPLATE_IDS) {
		const html = renderProTemplate(id, brand);
		assert.match(html, /^<table role="presentation"/, id);
		assert.match(html, /ADesign/, id);
		assert.match(html, /Hola \[Nombre\],/, id);
		assert.match(html, /809-000-0000/, id);
		assert.match(html, /href="https:\/\/adesign\.do\/"/, id);
		assert.match(html, /Confidencial/, id);
		assert.match(html, /Anthony Espinal/, id);
		assert.match(html, /Software a medida/, id);
		assert.match(html, /href="mailto:hola@adesign\.do"/, id);
		assert.match(html, /href="tel:809-000-0000"|href="tel:8090000000"/, id);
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

test("the footer reads like the signature: icons from this site, a gradient line", () => {
	const html = renderProTemplate("classic", brand, "https://mail.adesign.do");
	assert.match(html, /src="https:\/\/mail\.adesign\.do\/email-icons\/tel\.png"/);
	assert.match(html, /email-icons\/map\.png/);
	assert.doesNotMatch(renderProTemplate("classic", brand, "http://localhost:3000"), /email-icons/);
	assert.equal(iconOrigin("https://mail.adesign.do/x"), "https://mail.adesign.do");
	assert.deepEqual(gradientSteps("#000000", "#ffffff", 3), ["#000000", "#808080", "#ffffff"]);
	assert.match(html, /background:#1994d2/);
	assert.match(html, /background:#755bcf/);
});

test("a logo replaces the name in the header", () => {
	const html = renderProTemplate("band", { ...brand, logoUrl: "https://adesign.do/logo.png" });
	assert.match(html, /<img src="https:\/\/adesign\.do\/logo\.png" alt="ADesign"/);
});

test("the saved brand is read over the mailbox defaults", () => {
	const fallback = defaultBrand({ displayName: "Raíz", hostname: "raiz.do", localPart: "hola" });
	assert.equal(fallback.website, "www.raiz.do");
	assert.equal(fallback.email, "hola@raiz.do");
	assert.equal(fallback.person, "Raíz");
	assert.deepEqual(parseStoredBrand(null, fallback), fallback);
	assert.deepEqual(parseStoredBrand("nope", fallback), fallback);
	const stored = parseStoredBrand(JSON.stringify({ phone: "809", color: "bad", extra: 1, name: 5 }), fallback);
	assert.equal(stored.phone, "809");
	assert.equal(stored.person, "Raíz");
	assert.equal(stored.color, "#c4069f");
	assert.equal("extra" in stored, false);
});

test("the footer can use its own logo, else the header logo", () => {
	const both = renderProTemplate("classic", { ...brand, logoUrl: "https://x.do/head.png", footerLogoUrl: "https://x.do/foot.png" });
	assert.match(both, /src="https:\/\/x\.do\/head\.png"/);
	assert.match(both, /src="https:\/\/x\.do\/foot\.png" width="80"/);
	const shared = renderProTemplate("classic", { ...brand, logoUrl: "https://x.do/head.png", footerLogoUrl: "" });
	assert.match(shared, /src="https:\/\/x\.do\/head\.png" width="80"/);
	const unsafe = renderProTemplate("classic", { ...brand, logoUrl: "", footerLogoUrl: "javascript:alert(1)" });
	assert.doesNotMatch(unsafe, /javascript:/);
});

test("templates fill the width and follow the reader's light or dark theme", () => {
	for (const id of PRO_TEMPLATE_IDS) {
		const html = renderProTemplate(id, brand, "https://mail.adesign.do");
		assert.doesNotMatch(html, /max-width:600px/, id);
		assert.doesNotMatch(html, /background:#(?:ffffff|f8fafc|f1f5f9)/, id);
		assert.doesNotMatch(html, /color:#(?:334155|0f172a)/, id);
	}
});

test("the composer shows only the sender's own template images", () => {
	const logos = brandLogoUrls([JSON.stringify({ logoUrl: "https://adesign.do/logo.png", footerLogoUrl: "http://x.do/a.png" }), "nope", null]);
	assert.deepEqual([...logos], ["https://adesign.do/logo.png"]);
	assert.equal(isTemplateImage("https://adesign.do/logo.png", "https://mail.adesign.do", logos), true);
	assert.equal(isTemplateImage("https://mail.adesign.do/email-icons/tel.png", "https://mail.adesign.do", logos), true);
	assert.equal(isTemplateImage("https://mail.adesign.do/api/logout", "https://mail.adesign.do", logos), false);
	assert.equal(isTemplateImage("https://tracker.example/pixel.gif", "https://mail.adesign.do", logos), false);
});
