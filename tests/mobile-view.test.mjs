import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(root, "node_modules", "mailflare-mobile-view-test-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: { utils: join(root, "src/components/mobile/mobile-utils.ts"), expand: join(root, "src/lib/calendar/tool-occurrences.ts"), compose: join(root, "src/components/compose/sender-domain-utils.ts"), redirect: join(root, "src/components/mobile/mobile-redirect.ts"), mailboxes: join(root, "src/components/mailbox-provider-utils.ts") },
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

const { boxQuery, dayGroup, dayKey, groupByDay, initialsFor, leftSwipeAction, mobilePathFor, parseStoredBox, sameBox, reviveEventRow, reviveOverrides, shiftDayKey, weekKeys } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
const { expandToolEvents } = await import(pathToFileURL(join(outDir, "expand.mjs")).href);
const { serverLandingFor } = await import(pathToFileURL(join(outDir, "redirect.mjs")).href);
const { pickSelectedMailbox } = await import(pathToFileURL(join(outDir, "mailboxes.mjs")).href);

const zone = "America/Santo_Domingo";
const now = new Date("2026-12-16T15:00:00Z");

test("messages are grouped by the reader's day, not UTC", () => {
	assert.equal(dayKey(new Date("2026-12-17T02:00:00Z"), zone), "2026-12-16");
	assert.equal(dayGroup("2026-12-16T05:00:00Z", now, zone), "today");
	assert.equal(dayGroup("2026-12-16T03:00:00Z", now, zone), "yesterday");
	assert.equal(dayGroup("2026-12-12T12:00:00Z", now, zone), "week");
	assert.equal(dayGroup("2026-12-01T12:00:00Z", now, zone), "older");
	const groups = groupByDay([
		{ id: "a", createdAt: "2026-12-16T14:00:00Z" },
		{ id: "b", createdAt: "2026-12-16T13:00:00Z" },
		{ id: "c", createdAt: "2026-12-15T13:00:00Z" },
		{ id: "d", createdAt: "2026-11-01T13:00:00Z" },
	], now, zone);
	assert.deepEqual(groups.map((group) => [group.group, group.items.map((item) => item.id)]), [["today", ["a", "b"]], ["yesterday", ["c"]], ["older", ["d"]]]);
});

test("the app moves the inbox and opened messages to the phone view only", () => {
	assert.equal(mobilePathFor("/"), "/m");
	assert.equal(mobilePathFor("/inbox"), "/m");
	assert.equal(mobilePathFor("/inbox/msg_123"), "/m/mail/msg_123");
	assert.equal(mobilePathFor("/inbox/../admin"), null);
	assert.equal(mobilePathFor("/settings"), null);
	assert.equal(mobilePathFor("/calendar"), null);
	assert.equal(mobilePathFor("/m"), null);
	assert.equal(mobilePathFor("/inbox", "?settings=appearance"), "/m?settings=appearance");
	assert.equal(mobilePathFor("/inbox", "?settings=mailboxes%2Fmb_1&x=1"), "/m?settings=mailboxes%2Fmb_1");
	assert.equal(mobilePathFor("/inbox", "?x=1"), "/m");
});

test("weeks start on Monday and day keys shift across months", () => {
	assert.deepEqual(weekKeys("2026-12-16"), ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"]);
	assert.equal(weekKeys("2026-12-20")[0], "2026-12-14");
	assert.equal(shiftDayKey("2026-12-30", 7), "2027-01-06");
	assert.equal(shiftDayKey("2026-03-01", -1), "2026-02-28");
});

test("initials come from names or the local part of an address", () => {
	assert.equal(initialsFor("Laura Martínez"), "LM");
	assert.equal(initialsFor("ventas@copremfa.mil.do"), "V");
	assert.equal(initialsFor("juan.perez@x.do"), "JP");
	assert.equal(initialsFor(""), "?");
});

test("calendar rows from JSON expand into the week's occurrences", () => {
	const row = reviveEventRow({
		id: "evt_1", title: "Reunión semanal", description: "", location: "Oficina", attendees: "[\"ana@x.do\"]", color: "blue",
		repeat: "weekly", repeatDays: null, repeatInterval: 1, repeatUntil: null, repeatWeekday: null, repeatWeek: null,
		excludedOccurrences: null, timeZone: zone, responseStatus: null, rrule: null,
		startsAt: "2026-12-01T14:00:00.000Z", endsAt: "2026-12-01T15:00:00.000Z",
	});
	assert.ok(row.startsAt instanceof Date);
	const start = new Date("2026-12-14T00:00:00Z");
	const end = new Date("2026-12-21T00:00:00Z");
	const occurrences = expandToolEvents([row], start, end, 50, reviveOverrides({}));
	assert.deepEqual(occurrences.map((occurrence) => occurrence.startsAt), ["2026-12-15T14:00:00.000Z"]);
	assert.deepEqual(occurrences[0].attendees, ["ana@x.do"]);
	const moved = reviveOverrides({ evt_1: [{ occurrenceMs: Date.parse("2026-12-15T14:00:00Z"), startsAt: "2026-12-16T16:00:00Z", endsAt: "2026-12-16T17:00:00Z" }] });
	assert.equal(expandToolEvents([row], start, end, 50, moved)[0].startsAt, "2026-12-16T16:00:00.000Z");
});

test("the composer offers only From addresses on the open mailbox's domain", async () => {
	const { senderOptionsForDomain } = await import(pathToFileURL(join(outDir, "compose.mjs")).href);
	const options = ["hola@adesign.do", "soporte@adesign.do", "aespinal@anthonyad.com", "web@anthonyad.com", "hola@raiz.do"].map((address) => ({ address }));
	assert.deepEqual(senderOptionsForDomain(options, "anthonyad.com").map((option) => option.address), ["aespinal@anthonyad.com", "web@anthonyad.com"]);
	assert.deepEqual(senderOptionsForDomain(options, "ADesign.do").map((option) => option.address), ["hola@adesign.do", "soporte@adesign.do"]);
	assert.equal(senderOptionsForDomain(options, "otro.do").length, 5);
	assert.equal(senderOptionsForDomain(options, null).length, 5);
});

test("each box lists with the web's filters and swipes the right way", () => {
	assert.deepEqual(boxQuery({ kind: "system", id: "inbox" }), { status: "received" });
	assert.deepEqual(boxQuery({ kind: "system", id: "starred" }), { starred: "true" });
	assert.deepEqual(boxQuery({ kind: "system", id: "drafts" }), { status: "draft" });
	assert.deepEqual(boxQuery({ kind: "system", id: "trash" }), { status: "trash" });
	assert.deepEqual(boxQuery({ kind: "folder", id: "fld_1", name: "Clientes", color: "#db2777" }), { status: "received", folderId: "fld_1" });
	assert.equal(leftSwipeAction({ kind: "system", id: "inbox" }), "archive");
	assert.equal(leftSwipeAction({ kind: "system", id: "trash" }), "inbox");
	assert.equal(leftSwipeAction({ kind: "system", id: "sent" }), null);
	assert.equal(leftSwipeAction({ kind: "folder", id: "f", name: "x", color: "#2563eb" }), "archive");
	assert.equal(sameBox({ kind: "folder", id: "f", name: "a", color: "" }, { kind: "folder", id: "f", name: "b", color: "" }), true);
	assert.deepEqual(parseStoredBox(JSON.stringify({ kind: "system", id: "spam" })), { kind: "system", id: "spam" });
	assert.deepEqual(parseStoredBox(JSON.stringify({ kind: "system", id: "nope" })), { kind: "system", id: "inbox" });
	assert.deepEqual(parseStoredBox("{"), { kind: "system", id: "inbox" });
	assert.deepEqual(parseStoredBox(null), { kind: "system", id: "inbox" });
});

test("list previews decode entities and drop invisible padding", async () => {
	const { cleanSnippet } = await import(pathToFileURL(join(outDir, "utils.mjs")).href);
	assert.equal(cleanSnippet("favoritos en Disney+. &zwnj; &zwnj;&nbsp;‌ ‌"), "favoritos en Disney+.");
	assert.equal(cleanSnippet("Tom &amp; Jerry &#8212; &#x41;\u200b"), "Tom & Jerry — A");
	assert.equal(cleanSnippet("&unknown; stays"), "&unknown; stays");
	assert.equal(cleanSnippet(null), "");
});

test("the app is sent straight to the phone view, so its opening plays once", () => {
	const app = "Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 MailDesign";
	const browser = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36";
	assert.equal(serverLandingFor("/inbox", app, undefined), "/m");
	assert.equal(serverLandingFor("/inbox", browser, undefined), "/inbox");
	assert.equal(serverLandingFor("/inbox", null, undefined), "/inbox");
	// The full web version chosen in this app session wins.
	assert.equal(serverLandingFor("/inbox", app, "1"), "/inbox");
	// Another landing app (Calendar first, no Email) is left alone.
	assert.equal(serverLandingFor("/calendar", app, undefined), "/calendar");
});

test("the warm-up opens the same mailbox the view will", () => {
	const items = [{ id: "a", isPrimary: false }, { id: "b", isPrimary: true }, { id: "c", isPrimary: false }];
	assert.equal(pickSelectedMailbox(items, "c")?.id, "c");
	assert.equal(pickSelectedMailbox(items, "gone")?.id, "b");
	assert.equal(pickSelectedMailbox(items, null)?.id, "b");
	assert.equal(pickSelectedMailbox([{ id: "x", isPrimary: false }], null)?.id, "x");
	assert.equal(pickSelectedMailbox([], null), null);
});
