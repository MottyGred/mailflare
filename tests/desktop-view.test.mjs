import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-desktop-view-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: {
		utils: join(root, "src/components/desktop/desktop-utils.ts"),
		motion: join(root, "src/components/desktop/list-motion-utils.ts"),
	},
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

const { DESKTOP_MIN_WIDTH, browserPathFor, desktopHref, desktopMessageId, installedPathFor } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
const { rowMoves } = await import(pathToFileURL(join(outDir, "motion.mjs")).href);
const wide = DESKTOP_MIN_WIDTH + 400;
const narrow = DESKTOP_MIN_WIDTH - 1;

test("a wide installed window opens the desktop view from the landing page, the inbox and the phone view", () => {
	assert.equal(installedPathFor("/", "", wide), "/escritorio");
	assert.equal(installedPathFor("/inbox", "", wide), "/escritorio");
	assert.equal(installedPathFor("/inbox/", "", wide), "/escritorio");
	assert.equal(installedPathFor("/m", "", wide), "/escritorio");
	assert.equal(installedPathFor("/inbox/abc_123", "", wide), "/escritorio?id=abc_123");
	assert.equal(installedPathFor("/m/mail/abc-1", "", wide), "/escritorio?id=abc-1");
});

test("a wide installed window keeps every other screen and settings", () => {
	assert.equal(installedPathFor("/escritorio", "", wide), null);
	assert.equal(installedPathFor("/calendar", "", wide), null);
	assert.equal(installedPathFor("/login", "", wide), null);
	assert.equal(installedPathFor("/sent", "", wide), null);
	assert.equal(installedPathFor("/inbox", "?settings=account", wide), "/escritorio?settings=account");
	assert.equal(installedPathFor("/inbox/x1", "?settings=account", wide), "/escritorio?id=x1&settings=account");
});

test("a narrow installed window gets the phone view, also from the desktop view", () => {
	assert.equal(installedPathFor("/", "", narrow), "/m");
	assert.equal(installedPathFor("/inbox/x1", "", narrow), "/m/mail/x1");
	assert.equal(installedPathFor("/escritorio", "", narrow), "/m");
	assert.equal(installedPathFor("/escritorio", "?id=x1", narrow), "/m/mail/x1");
	assert.equal(installedPathFor("/escritorio", "?settings=inbox", narrow), "/m?settings=inbox");
	assert.equal(installedPathFor("/m", "", narrow), null);
});

test("the open conversation lives in ?id= and only message-shaped ids count", () => {
	assert.equal(desktopMessageId("id=abc_1"), "abc_1");
	assert.equal(desktopMessageId("?id=abc"), "abc");
	assert.equal(desktopMessageId("id=../x"), null);
	assert.equal(desktopMessageId(""), null);
	assert.equal(desktopHref(null), "/escritorio");
	assert.equal(desktopHref("m1"), "/escritorio?id=m1");
	assert.equal(desktopHref("m1", "id=old&settings=appearance&compose=1"), "/escritorio?id=m1&settings=appearance");
	assert.equal(desktopHref(null, "?settings=appearance"), "/escritorio?settings=appearance");
});

test("a wide browser tab opens the desktop view; a narrow one keeps its screen", () => {
	assert.equal(browserPathFor("/inbox", "", wide), "/escritorio");
	assert.equal(browserPathFor("/inbox/m9", "", wide), "/escritorio?id=m9");
	assert.equal(browserPathFor("/calendar", "", wide), null);
	// The public home page stays for visitors in a browser; the server moves signed-in ones.
	assert.equal(browserPathFor("/", "", wide), null);
	assert.equal(browserPathFor("/inbox", "", narrow), null);
	assert.equal(browserPathFor("/escritorio", "", narrow), null);
});

test("Shift-click picks every row between the last pick and this one", async () => {
	const { rangeBetween } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
	const order = ["a", "b", "c", "d", "e"];
	assert.deepEqual(rangeBetween(order, "b", "d"), ["b", "c", "d"]);
	assert.deepEqual(rangeBetween(order, "d", "a"), ["a", "b", "c", "d"]);
	assert.deepEqual(rangeBetween(order, null, "c"), ["c"]);
	assert.deepEqual(rangeBetween(order, "gone", "c"), ["c"]);
	assert.deepEqual(rangeBetween(order, "a", "zz"), []);
});

test("mailto: links from Windows open the composer with their fields", async () => {
	const { parseMailto } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
	assert.deepEqual(parseMailto("mailto:hola@adesign.do"), { to: ["hola@adesign.do"], cc: [], subject: "", body: "" });
	assert.deepEqual(
		parseMailto("MAILTO:a@x.do,b@y.do?subject=Cotizaci%C3%B3n%20web&body=Hola%0Amundo&cc=c@z.do"),
		{ to: ["a@x.do", "b@y.do"], cc: ["c@z.do"], subject: "Cotización web", body: "Hola\nmundo" },
	);
	assert.deepEqual(parseMailto("mailto:?subject=Hola"), { to: [], cc: [], subject: "Hola", body: "" });
	assert.equal(parseMailto("mailto:"), null);
	assert.equal(parseMailto("https://x.do"), null);
	assert.deepEqual(parseMailto("mailto:a+tag@x.do").to, ["a+tag@x.do"]);
});

const tops = (...ids) => new Map(ids.map((id, index) => [id, index * 100]));
const view = { top: 0, bottom: 500 };

test("rows under one that left glide up, and the ones above stay still", () => {
	assert.deepEqual(rowMoves(tops("a", "b", "c", "d"), tops("a", "c", "d"), view), [
		{ id: "c", kind: "move", by: 100 },
		{ id: "d", kind: "move", by: 100 },
	]);
});

test("new mail on top fades in while the rest make room", () => {
	assert.deepEqual(rowMoves(tops("a", "b"), tops("new", "a", "b"), view), [
		{ id: "new", kind: "enter" },
		{ id: "a", kind: "move", by: -100 },
		{ id: "b", kind: "move", by: -100 },
	]);
});

test("rows loaded at the end, rows off screen and another list do not animate", () => {
	assert.deepEqual(rowMoves(tops("a", "b"), tops("a", "b", "c"), view), []);
	assert.deepEqual(rowMoves(tops("x", "y"), tops("a", "b"), view), []);
	assert.deepEqual(rowMoves(tops("z", "a", "b"), tops("a", "b"), { top: 0, bottom: 50 }), [{ id: "a", kind: "move", by: 100 }]);
});
