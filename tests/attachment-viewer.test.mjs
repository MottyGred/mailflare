import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-attachment-viewer-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { viewer: join(root, "src/components/mobile/attachment-viewer-utils.ts") },
	outdir: outDir,
	outExtension: { ".js": ".mjs" },
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	alias: { "@": join(root, "src") },
});
const { attachmentPreview, attachmentUrl } = await import(pathToFileURL(join(outDir, "viewer.mjs")).href);

test("a PDF opens in the app where the browser can show one", () => {
	assert.equal(attachmentPreview({ type: "application/pdf", size: 163652 }, true), "pdf");
	assert.equal(attachmentPreview({ type: "application/pdf; name=\"cv.pdf\"", size: 1 }, true), "pdf");
	assert.equal(attachmentPreview({ type: "application/pdf", size: 1 }, false), "none");
});

test("only types the server serves inline are previewed", () => {
	assert.equal(attachmentPreview({ type: "image/png", size: 1 }, true), "image");
	assert.equal(attachmentPreview({ type: "audio/mpeg", size: 1 }, true), "audio");
	assert.equal(attachmentPreview({ type: "video/mp4", size: 1 }, true), "video");
	assert.equal(attachmentPreview({ type: "text/csv", size: 1 }, true), "text");
	assert.equal(attachmentPreview({ type: "text/plain", size: 5_000_000 }, true), "none");
	for (const type of ["image/svg+xml", "text/html", "application/octet-stream", "application/zip", ""]) {
		assert.equal(attachmentPreview({ type, size: 1 }, true), "none");
	}
});

test("a flagged file is downloaded only with the acknowledgement", () => {
	assert.equal(attachmentUrl("m", "a", "download"), "/api/messages/m/attachments/a?download=1");
	assert.equal(attachmentUrl("m", "a", "acknowledged-download"), "/api/messages/m/attachments/a?download=1&acknowledge=1");
});
