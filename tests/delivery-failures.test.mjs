import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadApp } from "./helpers/real-db.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { app, newDatabase } = await loadApp("delivery-failures", `
	export { processSendingEvent, listDeliveryFailures } from "./src/lib/delivery/failures.ts";
	export { classifyFailure, isSendingEvent, readFailureEvent } from "./src/lib/delivery/delivery-event-utils.ts";
	export { isUndelivered, sentMessageIds, chunkIds } from "./src/components/mobile/mobile-utils.ts";
`);

const GMAIL = "552 5.7.0 This message was blocked because its content presents a potential security issue. https://support.google.com/mail/?p=BlockedMessage - gsmtp";
const event = (type, extra = {}) => ({
	type: `cf.email.sending.message.${type}`,
	source: { type: "email.sending", domain: "one.test" },
	payload: { eventId: "e1", messageId: "<sent-1@one.test>", sender: "me@one.test", recipient: "Friend@Gmail.com", subject: "Codigo", delivery: { status: type, smtpResponse: GMAIL }, ...extra },
});

async function fixture(t) {
	const { env, sqlite, db } = await newDatabase(t, `
		INSERT INTO users (id, email, password_hash, name, role, is_primary_admin, created_at) VALUES ('admin', 'owner@one.test', 'hash', 'Owner', 'admin', 1, 1);
		INSERT INTO domains (id, user_id, hostname, zone_id, status, created_at) VALUES ('one', 'admin', 'one.test', 'zone-one', 'active', 1);
		INSERT INTO mailboxes (id, user_id, domain_id, local_part, created_at) VALUES ('box', 'admin', 'one', 'me', 1);
		INSERT INTO messages (id, user_id, mailbox_id, direction, provider_message_id, from_addr, to_addr, subject, status, thread_id, created_at)
			VALUES ('sent', 'admin', 'box', 'outbound', '<sent-1@one.test>', '"Me" <me@one.test>', 'friend@gmail.com, other@x.test', 'Codigo', 'sent', 'thr', unixepoch());
	`);
	const sent = [];
	env.REALTIME = { getByName: (user) => ({ fetch: async (_url, init) => { sent.push({ user, body: JSON.parse(init.body) }); return new Response(null, { status: 204 }); } }) };
	env.ASSETS = { fetch: async (url) => new Response(readFileSync(join(root, "public", new URL(url).pathname))) };
	const notices = () => sqlite.prepare("SELECT * FROM messages WHERE direction = 'inbound'").all();
	return { env, db, sent, notices, sqlite };
}

test("a refused message is marked and its sender gets one unread notice, also when the event comes twice", async (t) => {
	const { env, db, sent, notices, sqlite } = await fixture(t);
	assert.equal(await app.processSendingEvent(env, event("bounced")), true);
	assert.equal(await app.processSendingEvent(env, event("bounced")), true);
	const [notice, ...rest] = notices();
	assert.equal(rest.length, 0);
	assert.equal(notice.subject, "No entregado: Codigo");
	assert.equal(notice.from_addr, '"Entrega de correo" <mailer-daemon@one.test>');
	assert.equal(notice.status, "received");
	assert.equal(notice.read, 0);
	assert.notEqual(notice.thread_id, "thr");
	assert.match(notice.text_body, /no le llegó a friend@gmail\.com/);
	assert.match(notice.text_body, /Google Drive/);
	assert.match(notice.text_body, /552 5\.7\.0/);
	assert.deepEqual(sent.map((entry) => [entry.user, entry.body.type, entry.body.messageId]), [["admin", "new_message", notice.id]]);
	assert.equal(sqlite.prepare("SELECT status FROM messages WHERE id = 'sent'").get().status, "sent");
	assert.deepEqual(await app.listDeliveryFailures(db, ["sent", notice.id], ["box"]), { sent: [{ recipient: "friend@gmail.com", reason: "blockedContent", detail: GMAIL }] });
	assert.deepEqual(await app.listDeliveryFailures(db, ["sent"], ["someone-elses"]), {});
});

test("each refused recipient gets its own notice", async (t) => {
	const { env, db, notices } = await fixture(t);
	await app.processSendingEvent(env, event("bounced"));
	await app.processSendingEvent(env, event("rejected", { recipient: "other@x.test", delivery: { status: "rejected" } }));
	assert.equal(notices().length, 2);
	assert.deepEqual((await app.listDeliveryFailures(db, ["sent"], ["box"])).sent.map((failure) => failure.reason).sort(), ["blockedContent", "suppressed"]);
});

test("deliveries, retries in progress and complaints change nothing", async (t) => {
	const { env, notices } = await fixture(t);
	for (const type of ["delivered", "deferred", "complained"]) assert.equal(await app.processSendingEvent(env, event(type)), true);
	assert.equal(notices().length, 0);
});

test("a failure of a message that is not stored here asks to be tried again and writes nothing", async (t) => {
	const { env, notices, sqlite } = await fixture(t);
	assert.equal(await app.processSendingEvent(env, event("bounced", { messageId: "smtp@one.test", subject: "Aviso" })), false);
	assert.equal(notices().length, 0);
	assert.equal(sqlite.prepare("SELECT count(*) AS n FROM plugin_records WHERE plugin_id = 'core-delivery'").get().n, 0);
});

test("an id that is not the Message-ID falls back to sender, subject and recipient", async (t) => {
	const { env, db, sqlite } = await fixture(t);
	sqlite.exec("UPDATE messages SET subject = 'Solicitud de información' WHERE id = 'sent'");
	const subject = "Solicitud de =?utf-8?b?aW5mb3JtYWNpw7Nu?=";
	assert.equal(await app.processSendingEvent(env, event("bounced", { messageId: "0101-x", subject, recipient: "stranger@x.test" })), false);
	assert.equal(await app.processSendingEvent(env, event("bounced", { messageId: "0101-x", subject })), true);
	assert.equal((await app.listDeliveryFailures(db, ["sent"], ["box"])).sent.length, 1);
});

test("server answers map to a reason", () => {
	const cases = {
		[GMAIL]: "blockedContent",
		"permanent error (550): 5.7.1 Service unavailable, Client host [104.30.16.118] blocked using Spamhaus.": "blockedServer",
		"550 5.1.1 The email account that you tried to reach does not exist. NoSuchUser": "unknownAddress",
		"452 4.2.2 The recipient's inbox is out of storage space. OverQuotaTemp": "mailboxFull",
		"552 5.3.4 Message size exceeds fixed limit": "tooLarge",
		"Cannot send emails to this recipient. This email address has been suppressed due to repeated bounces": "suppressed",
		"554 Transaction failed": "other",
	};
	for (const [detail, reason] of Object.entries(cases)) assert.equal(app.classifyFailure(detail), reason, detail);
	assert.equal(app.isSendingEvent({ kind: "email.scheduled" }), false);
	assert.equal(app.isSendingEvent(null), false);
	assert.equal(app.readFailureEvent(event("bounced", { recipient: "" })), null);
});

test("lists ask only about conversations whose newest message we sent", () => {
	const rows = [{ id: "a", direction: "outbound", threadMessageIds: ["a", "b"] }, { id: "c", direction: "inbound" }];
	assert.deepEqual(app.sentMessageIds(rows), ["a", "b"]);
	assert.equal(app.isUndelivered(rows[0], { b: [] }), true);
	assert.equal(app.isUndelivered(rows[1], { b: [] }), false);
	assert.deepEqual(app.chunkIds(["1", "2", "3"], 2), [["1", "2"], ["3"]]);
});

test("the Worker routes sending events before it rejects unknown messages, with one second look", () => {
	const source = readFileSync(join(root, "worker.ts"), "utf8");
	assert.ok(source.indexOf("isSendingEvent(msg.body)") < source.indexOf("Unknown queue message type"));
	assert.match(source, /processSendingEvent\(env, msg\.body\)\) && msg\.attempts === 1/);
});
