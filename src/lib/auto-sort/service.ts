import { and, asc, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { contacts, domains, folders, mailboxes, mailboxSenderPreferences, messages, pluginRecords, users } from "@/db/schema";
import { isMissingTableError } from "@/lib/database-errors";
import { getEmailAddress } from "@/lib/email/address";
import type { MailHeaders } from "@/lib/email/bulk-mail";
import { parseRawMime } from "@/lib/email/parse";
import { readHeaderMap } from "@/lib/email/provider-trace";
import { newId } from "@/lib/ids";
import { analyzeSpam } from "@/lib/spam/engine";
import { ExternalSpamIntelligenceProvider } from "@/lib/spam/providers/external";
import { getSpamIntelligenceConfig } from "@/lib/spam/settings";
import { AUTO_SORT_FOLDERS, decideAutoSort, type AutoSortKind } from "./auto-sort-utils";

type Db = ReturnType<typeof getDb>;

/** The installation-wide switch lives in `plugin_records`, so it needs no migration. A missing row means off: an admin turns it on. */
const SETTINGS_ID = "core-auto-sort/settings/default";

export async function isAutoSortEnabled(db: Db): Promise<boolean> {
	try {
		const [row] = await db.select({ data: pluginRecords.data }).from(pluginRecords).where(eq(pluginRecords.id, SETTINGS_ID)).limit(1);
		if (!row) return false;
		return (JSON.parse(row.data) as { enabled?: boolean }).enabled === true;
	} catch (error) {
		if (!isMissingTableError(error)) console.error("Auto-sort setting lookup failed", error);
		return false;
	}
}

export async function setAutoSortEnabled(db: Db, enabled: boolean): Promise<void> {
	const data = JSON.stringify({ enabled });
	await db.insert(pluginRecords).values({
		id: SETTINGS_ID,
		pluginId: "core-auto-sort",
		collection: "settings",
		recordId: "default",
		data,
		updatedAt: new Date(),
	}).onConflictDoUpdate({ target: pluginRecords.id, set: { data, updatedAt: new Date() } });
}

/** Hostnames this installation serves. Mail from them is the user's own and stays in the inbox. */
export async function listOwnDomains(db: Db): Promise<Set<string>> {
	const rows = await db.select({ hostname: domains.hostname }).from(domains);
	return new Set(rows.map((row) => row.hostname.toLowerCase()));
}

/** The mailbox's folder for `kind`, created on first use. An existing folder of that name is reused. */
export async function ensureAutoSortFolder(db: Db, mailbox: { id: string; userId: string }, kind: AutoSortKind): Promise<string | null> {
	const spec = AUTO_SORT_FOLDERS[kind];
	const where = and(eq(folders.mailboxId, mailbox.id), eq(folders.name, spec.name));
	let [folder] = await db.select({ id: folders.id }).from(folders).where(where).limit(1);
	if (!folder) {
		await db.insert(folders).values({ id: newId("fld"), userId: mailbox.userId, mailboxId: mailbox.id, name: spec.name, color: spec.color }).onConflictDoNothing();
		[folder] = await db.select({ id: folders.id }).from(folders).where(where).limit(1);
	}
	return folder?.id ?? null;
}

async function senderOverride(db: Db, mailboxId: string, sender: string): Promise<"inbox" | "promotions" | null> {
	if (!sender) return null;
	try {
		const [row] = await db.select({ override: mailboxSenderPreferences.categoryOverride }).from(mailboxSenderPreferences)
			.where(and(eq(mailboxSenderPreferences.mailboxId, mailboxId), eq(mailboxSenderPreferences.senderAddress, sender))).limit(1);
		return row?.override ?? null;
	} catch {
		return null;
	}
}

/**
 * Picks the automatic folder for one inbound message, creating it when needed. Never throws:
 * sorting must not block delivery, so any failure keeps the mail in the inbox.
 */
export async function pickAutoSortFolder(db: Db, input: {
	mailbox: { id: string; userId: string };
	from: string;
	headers?: MailHeaders | null;
	hasUnsubscribe?: boolean;
	category?: string | null;
	contactSource?: string | null;
	isReply?: boolean;
	ownDomains?: ReadonlySet<string>;
}): Promise<{ kind: AutoSortKind; folderId: string } | null> {
	try {
		if (!(await isAutoSortEnabled(db))) return null;
		const sender = getEmailAddress(input.from).toLowerCase();
		const kind = decideAutoSort({
			from: input.from,
			headers: input.headers,
			hasUnsubscribe: input.hasUnsubscribe,
			category: input.category,
			correspondent: input.contactSource === "manual" || input.contactSource === "outbound",
			isReply: input.isReply,
			ownDomains: input.ownDomains ?? await listOwnDomains(db),
			override: await senderOverride(db, input.mailbox.id, sender),
		});
		if (!kind) return null;
		const folderId = await ensureAutoSortFolder(db, input.mailbox, kind);
		return folderId ? { kind, folderId } : null;
	} catch (error) {
		console.error(`Auto-sort failed for mailbox ${input.mailbox.id}`, error);
		return null;
	}
}

export type AutoSortBatchResult = {
	scanned: number;
	moved: Record<AutoSortKind, number>;
	spam: number;
	/** Pass back to continue; null when every inbox message has been checked. */
	nextCursor: string | null;
};

/** Messages per request: each may read its raw MIME for the spam check, so keep requests short. */
const BATCH_SIZE = 40;

/**
 * Sorts the existing inbox of every mailbox, oldest id first from `cursor`. Messages that were
 * never spam-checked (imported mail) are analysed from their stored MIME first and moved to
 * Spam when the owner's filter says so; the rest go to the automatic folders.
 */
export async function runAutoSortBatch(env: CloudflareEnv, cursor: string | null): Promise<AutoSortBatchResult> {
	const db = getDb(env);
	const rows = await db.select({
		id: messages.id,
		mailboxId: messages.mailboxId,
		userId: messages.userId,
		fromAddr: messages.fromAddr,
		inReplyTo: messages.inReplyTo,
		hasUnsubscribe: messages.hasUnsubscribe,
		category: messages.category,
		rawR2Key: messages.rawR2Key,
		spamAnalyzedAt: messages.spamAnalyzedAt,
	}).from(messages).where(and(
		eq(messages.direction, "inbound"),
		eq(messages.status, "received"),
		isNull(messages.folderId),
		cursor ? gt(messages.id, cursor) : undefined,
	)).orderBy(asc(messages.id)).limit(BATCH_SIZE);

	const result: AutoSortBatchResult = { scanned: rows.length, moved: { promotions: 0, social: 0, notifications: 0 }, spam: 0, nextCursor: rows.length === BATCH_SIZE ? rows[rows.length - 1].id : null };
	if (!rows.length) return result;

	const ownDomains = await listOwnDomains(db);
	const mailboxIds = [...new Set(rows.map((row) => row.mailboxId).filter((id): id is string => !!id))];
	const owners = new Map((await db.select({ id: mailboxes.id, userId: mailboxes.userId }).from(mailboxes).where(inArray(mailboxes.id, mailboxIds))).map((row) => [row.id, row.userId]));
	const userIds = [...new Set(owners.values())];
	const filters = new Map((userIds.length ? await db.select({ id: users.id, enabled: users.spamProtectionEnabled, strictness: users.spamStrictness }).from(users).where(inArray(users.id, userIds)) : []).map((row) => [row.id, row]));
	const enabled = await isAutoSortEnabled(db);
	let intelligence: Awaited<ReturnType<typeof getSpamIntelligenceConfig>> | null = null;

	for (const row of rows) {
		const ownerId = row.mailboxId ? owners.get(row.mailboxId) : undefined;
		if (!row.mailboxId || !ownerId) continue;
		let headers: Record<string, string> | null = null;

		if (!row.spamAnalyzedAt && row.rawR2Key && filters.get(ownerId)?.enabled !== false) {
			try {
				const object = await env.BUCKET.get(row.rawR2Key);
				if (object) {
					const raw = await object.arrayBuffer();
					headers = readHeaderMap(raw);
					intelligence ??= await getSpamIntelligenceConfig(env);
					const analysis = await analyzeSpam(db, {
						mailboxId: row.mailboxId,
						userId: ownerId,
						envelopeFrom: row.fromAddr,
						headers,
						brands: intelligence.brands,
						strictness: filters.get(ownerId)?.strictness,
						message: await parseRawMime(raw),
						intelligenceProvider: new ExternalSpamIntelligenceProvider(intelligence, env.BUCKET),
					});
					const spam = analysis.verdict === "spam";
					await db.update(messages).set({
						spamScore: analysis.score,
						spamVerdict: analysis.verdict,
						spamSignals: JSON.stringify(analysis.signals),
						spamAnalyzedAt: new Date(),
						...(spam ? { status: "spam" } : {}),
					}).where(and(eq(messages.id, row.id), eq(messages.status, "received"), isNull(messages.folderId)));
					if (spam) { result.spam += 1; continue; }
				}
			} catch (error) {
				console.error(`Spam re-check failed for ${row.id}`, error);
			}
		}

		if (!enabled) continue;
		const sender = getEmailAddress(row.fromAddr).toLowerCase();
		let contactSource: string | null = null;
		if (sender) {
			const [contact] = await db.select({ source: contacts.source }).from(contacts).where(and(eq(contacts.userId, ownerId), eq(contacts.email, sender))).limit(1);
			contactSource = contact?.source ?? null;
		}
		const picked = await pickAutoSortFolder(db, {
			mailbox: { id: row.mailboxId, userId: ownerId },
			from: row.fromAddr,
			headers,
			hasUnsubscribe: row.hasUnsubscribe,
			category: row.category,
			contactSource,
			isReply: !!row.inReplyTo,
			ownDomains,
		});
		if (!picked) continue;
		await db.update(messages).set({ folderId: picked.folderId })
			.where(and(eq(messages.id, row.id), eq(messages.status, "received"), isNull(messages.folderId)));
		result.moved[picked.kind] += 1;
	}
	return result;
}
