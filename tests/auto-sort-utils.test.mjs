import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const directory = mkdtempSync(join(tmpdir(), "mailflare-auto-sort-"));
after(() => rmSync(directory, { recursive: true, force: true }));
const outfile = join(directory, "entry.mjs");
await build({
	stdin: {
		contents: `
			export * from "./src/lib/auto-sort/auto-sort-utils.ts";
			export * from "./src/components/admin/auto-sort-card-utils.ts";
		`,
		resolveDir: root,
		loader: "ts",
	},
	outfile,
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node22",
	logLevel: "silent",
	alias: { "@": join(root, "src") },
});
const { decideAutoSort, isSilentAutoSort, addAutoSortTotals, emptyAutoSortTotals } = await import(pathToFileURL(outfile).href);

const own = new Set(["adesign.do", "anthonyad.com"]);

test("social networks go to Redes sociales, even with unsubscribe headers", () => {
	assert.equal(decideAutoSort({ from: '"LinkedIn" <updates-noreply@linkedin.com>', hasUnsubscribe: true, category: "promotions" }), "social");
	assert.equal(decideAutoSort({ from: "notification@facebookmail.com" }), "social");
});

test("service notices go to Notificaciones", () => {
	assert.equal(decideAutoSort({ from: "Anthony Design <notifications@github.com>", hasUnsubscribe: true }), "notifications");
	assert.equal(decideAutoSort({ from: "microsoft-noreply@microsoft.com" }), "notifications");
	assert.equal(decideAutoSort({ from: "no-reply@accounts.google.com" }), "notifications");
	assert.equal(decideAutoSort({ from: "Meta <developers@developers.facebook.com>" }), "notifications");
	assert.equal(decideAutoSort({ from: "alerts@somebank.example" }), "notifications");
	assert.equal(decideAutoSort({ from: "robot@shop.example", headers: { "Auto-Submitted": "auto-generated" } }), "notifications");
});

test("marketing goes to Promociones", () => {
	assert.equal(decideAutoSort({ from: '"Netflix" <info@members.netflix.com>', hasUnsubscribe: true, category: "promotions" }), "promotions");
	assert.equal(decideAutoSort({ from: '"Temu" <email@market.temuemail.com>', hasUnsubscribe: true }), "promotions");
	assert.equal(decideAutoSort({ from: "uber@uber.com", hasUnsubscribe: true }), "promotions");
	assert.equal(decideAutoSort({ from: "eBay <ebay@reply.ebay.com>", category: "promotions" }), "promotions");
});

test("people, replies, own domains and inbox overrides stay in the inbox", () => {
	assert.equal(decideAutoSort({ from: "Anthony Gred <anthony@gmail.com>" }), null);
	assert.equal(decideAutoSort({ from: "news@brand.example", hasUnsubscribe: true, correspondent: true }), null);
	assert.equal(decideAutoSort({ from: "news@brand.example", hasUnsubscribe: true, isReply: true }), null);
	assert.equal(decideAutoSort({ from: "no-reply@adesign.do", ownDomains: own }), null);
	assert.equal(decideAutoSort({ from: "updates@linkedin.com", override: "inbox" }), null);
	assert.equal(decideAutoSort({ from: "person@company.example", override: "promotions" }), "promotions");
	assert.equal(decideAutoSort({ from: "disneyplus@trx.mail2.disneyplus.com" }), null);
	assert.equal(decideAutoSort({ from: "not an address" }), null);
});

test("only promotions and social are silent", () => {
	assert.equal(isSilentAutoSort("promotions"), true);
	assert.equal(isSilentAutoSort("social"), true);
	assert.equal(isSilentAutoSort("notifications"), false);
	assert.equal(isSilentAutoSort(null), false);
});

test("batch totals add up", () => {
	const totals = addAutoSortTotals(addAutoSortTotals(emptyAutoSortTotals(), { scanned: 40, spam: 2, moved: { promotions: 10, social: 5, notifications: 3 } }), { scanned: 11, spam: 1, moved: { promotions: 1, social: 0, notifications: 2 } });
	assert.deepEqual(totals, { scanned: 51, spam: 3, promotions: 11, social: 5, notifications: 5 });
});
