import { and, desc, eq, gte, inArray, type SQL } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { mailboxes, messages, pluginRecords } from "@/db/schema";
import { getEmailAddress, getEmailAddressList } from "@/lib/email/address";
import { buildNewMessageNotification } from "@/lib/email/inbound-notification";
import { buildSnippet } from "@/lib/email/parse";
import { createTranslator, DEFAULT_LOCALE, INSTALL_DEFAULT_LOCALE, loadMessages } from "@/lib/i18n/utils";
import type { Translator } from "@/lib/i18n/utils";
import { getMailboxNotificationUserIds, notifyUsersOfNewMessage } from "@/lib/realtime/utils";
import { readFailureEvent, type DeliveryFailure, type DeliveryFailureEvent } from "./delivery-event-utils";

/**
 * A provider accepts a message before the recipient's server does. When that server refuses it, Cloudflare
 * says so in an Email Sending event (a Queues event subscription on the outbound queue, see
 * docs/provider-cloudflare.md). Each one is kept as a `plugin_records` row, so no migration is needed:
 * `core-delivery/failure/<messageId>:<recipient>`, index key = message id.
 */
const PLUGIN = "core-delivery";
const COLLECTION = "failure";
/** Cloudflare gives up on a message long before this; it bounds the lookup by Message-ID. */
const LOOKBACK_MS = 30 * 24 * 60 * 60 * 1000;
/** Temporary refusals are retried for hours, not days. */
const FALLBACK_LOOKBACK_MS = 3 * 24 * 60 * 60 * 1000;
/** D1 allows 100 bound parameters per statement. */
const IN_CHUNK = 90;

/** The installation's language: a queue message carries no user preference. */
async function loadTranslator(env: CloudflareEnv): Promise<Translator> {
	try {
		return createTranslator(INSTALL_DEFAULT_LOCALE, await loadMessages(INSTALL_DEFAULT_LOCALE, (path) => env.ASSETS.fetch(new URL(path, "https://mailflare.local"))));
	} catch {
		return createTranslator(DEFAULT_LOCALE);
	}
}

async function digest(value: string): Promise<string> {
	const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
	return [...hash.slice(0, 12)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The stored message an event is about. Cloudflare does not document whether the event's id is the Message-ID
 * header, so an unknown id falls back to the newest message with that sender, subject and recipient.
 */
async function findSentMessage(db: AppDatabase, failure: DeliveryFailureEvent) {
	const find = (match: SQL | undefined, since: number, limit: number) => db.select({
		id: messages.id, subject: messages.subject, fromAddr: messages.fromAddr, toAddr: messages.toAddr, ccAddr: messages.ccAddr, bccAddr: messages.bccAddr,
		mailboxId: messages.mailboxId, ownerId: mailboxes.userId,
	}).from(messages).innerJoin(mailboxes, eq(mailboxes.id, messages.mailboxId))
		.where(and(match, eq(messages.direction, "outbound"), gte(messages.createdAt, new Date(Date.now() - since))))
		.orderBy(desc(messages.createdAt)).limit(limit);
	const [exact] = await find(inArray(messages.providerMessageId, [`<${failure.messageId}>`, failure.messageId]), LOOKBACK_MS, 1);
	if (exact || !failure.sender || !failure.subject) return exact;
	const similar = await find(and(eq(messages.subject, failure.subject), eq(messages.status, "sent")), FALLBACK_LOOKBACK_MS, 20);
	return similar.find((row) => getEmailAddress(row.fromAddr).toLowerCase() === failure.sender
		&& getEmailAddressList([row.toAddr, row.ccAddr, row.bccAddr].filter(Boolean).join(", ")).includes(failure.recipient));
}

/**
 * Handles one Email Sending event: marks the message, then puts a notice in the sender's inbox and announces
 * it like new mail. Queues may deliver an event twice, so both writes have a fixed key and only the first
 * announces. Returns false when a failure names no message stored here: mail an application sent over SMTP,
 * or one whose Message-ID is not saved yet (the caller tries once more).
 */
export async function processSendingEvent(env: CloudflareEnv, body: unknown): Promise<boolean> {
	const failure = readFailureEvent(body);
	if (!failure) return true;
	const db = getDb(env);
	const row = await findSentMessage(db, failure);
	if (!row?.mailboxId) return false;

	const { recipient, reason, detail } = failure;
	const recordId = `${row.id}:${await digest(recipient)}`;
	await db.insert(pluginRecords).values({
		id: `${PLUGIN}/${COLLECTION}/${recordId}`,
		pluginId: PLUGIN,
		collection: COLLECTION,
		recordId,
		data: JSON.stringify({ recipient, reason, detail } satisfies DeliveryFailure),
		indexKey: row.id,
		updatedAt: new Date(),
	}).onConflictDoNothing();

	const t = await loadTranslator(env);
	const subject = t("delivery.notice.subject", { subject: row.subject?.trim() || t("mobile.thread.noSubject") });
	const lines = [t("delivery.notice.intro", { recipient, subject: row.subject?.trim() || t("mobile.thread.noSubject") }), t(`delivery.reason.${reason}`)];
	if (detail) lines.push(t("delivery.serverSaid", { detail }));
	const textBody = lines.join("\n\n");
	const sender = getEmailAddress(row.fromAddr).toLowerCase();
	const senderAddress = `mailer-daemon@${sender.slice(sender.lastIndexOf("@") + 1)}`;
	const fromAddr = `"${t("delivery.notice.from").replaceAll('"', "")}" <${senderAddress}>`;
	const noticeId = `msg_ndr_${await digest(recordId)}`;
	// Its own conversation: in the sent message's thread it would count as an answer and close a follow-up reminder.
	const inserted = await db.insert(messages).values({
		id: noticeId,
		userId: row.ownerId,
		mailboxId: row.mailboxId,
		direction: "inbound",
		fromAddr,
		toAddr: sender,
		subject,
		snippet: buildSnippet(textBody, null),
		textBody,
		status: "received",
		threadId: noticeId,
		senderAddress: senderAddress.length > 191 ? null : senderAddress,
	}).onConflictDoNothing().returning({ id: messages.id });
	if (!inserted.length) return true;
	const userIds = await getMailboxNotificationUserIds(env, row.mailboxId, row.ownerId);
	await notifyUsersOfNewMessage(env, userIds, buildNewMessageNotification({ messageId: noticeId, mailboxId: row.mailboxId, fromAddr, contact: null, subject }));
	return true;
}

/** The refused recipients of each message, by message id, leaving out messages outside `mailboxIds`. */
export async function listDeliveryFailures(db: AppDatabase, messageIds: string[], mailboxIds: string[]): Promise<Record<string, DeliveryFailure[]>> {
	const allowed = new Set(mailboxIds);
	const failures: Record<string, DeliveryFailure[]> = {};
	for (let offset = 0; offset < messageIds.length; offset += IN_CHUNK) {
		const rows = await db.select({ messageId: messages.id, mailboxId: messages.mailboxId, data: pluginRecords.data }).from(pluginRecords)
			.innerJoin(messages, eq(messages.id, pluginRecords.indexKey))
			.where(and(eq(pluginRecords.pluginId, PLUGIN), eq(pluginRecords.collection, COLLECTION), inArray(pluginRecords.indexKey, messageIds.slice(offset, offset + IN_CHUNK))));
		for (const row of rows) {
			if (!row.mailboxId || !allowed.has(row.mailboxId)) continue;
			try {
				(failures[row.messageId] ??= []).push(JSON.parse(row.data) as DeliveryFailure);
			} catch {
				// A damaged row reads as no failure.
			}
		}
	}
	return failures;
}
