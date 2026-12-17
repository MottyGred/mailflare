import { and, count, desc, eq, isNotNull, isNull, lte, ne, or, type SQL } from "drizzle-orm";
import type { z } from "zod";
import { resolveRuleTarget } from "@/app/api/routing-rules/utils";
import { textToHtml } from "@/components/compose/rich-text-utils";
import { getDb } from "@/db";
import { folders, messages, routingRules } from "@/db/schema";
import { buildSnippet } from "@/lib/email/parse";
import { getMessageFollowUp, setFollowUp, updateFollowUp } from "@/lib/follow-ups/service";
import { newId } from "@/lib/ids";
import { applyMessageActionForUser } from "@/lib/messages/actions/service";
import type { MessageActionInput } from "@/lib/messages/actions/types";
import { addConversationNote, conversationForUser } from "@/lib/notes/service";
import { routingRuleSchema } from "@/lib/validators";
import { changeToolSchemas, MAX_ORGANIZE_EMAILS } from "./change-schema";
import { draftsVisibleTo } from "@/lib/email/draft-access";
import { buildSearchConditions } from "@/lib/search/conditions";
import { formatAgentDraftBody } from "./draft-format";
import { mailboxSender, ownMessage, publicMessage, requireAccess } from "./tools";
import type { AgentChangeToolName, AgentToolContext } from "./types";

export const CHANGE_TOOL_NAMES = Object.keys(changeToolSchemas) as AgentChangeToolName[];

const descriptions: Record<AgentChangeToolName, string> = {
	star_emails: "Star or unstar up to 20 emails.",
	snooze_emails: "Snooze up to 20 received inbox emails until a time, or end their snooze.",
	move_to_folder: "Move up to 20 received emails into a custom folder.",
	set_follow_up: "Set or remove a reminder on a sent email that fires if nobody replies.",
	create_inbox_rule: "Create a rule that files future mail of this mailbox into a folder, spam or trash. It cannot forward or reject.",
	unsubscribe_sender: "Unsubscribe from the mailing list that sent an email, using the list's own unsubscribe details.",
	save_template: "Save a new email template the user can reuse in the composer.",
	add_note: "Add a note to an email's conversation. Everyone who can read the mailbox sees it.",
	create_folder: "Create a custom folder in this mailbox. Check list_folders first so you do not create one that exists.",
	organize_emails: `Organize many received emails at once: every email matching a search query (up to ${MAX_ORGANIZE_EMAILS}, newest first) is moved to a folder, archived, trashed, marked spam, moved back to the inbox, marked read or unread, or starred. Use it instead of move_to_folder or move_emails when more than a few emails are involved. Run search_emails with the same query first to check what it matches.`,
};

type Input<Name extends AgentChangeToolName> = z.infer<(typeof changeToolSchemas)[Name]>;

async function loadEmails(context: AgentToolContext, ids: string[]) {
	return Promise.all([...new Set(ids)].map((emailId) => ownMessage(context, emailId)));
}

async function folderName(context: AgentToolContext, folderId: string) {
	const [folder] = await getDb(context.env).select({ name: folders.name }).from(folders).where(and(eq(folders.id, folderId), eq(folders.mailboxId, context.mailboxId))).limit(1);
	if (!folder) throw new Error("Folder not found. Use an id from list_folders.");
	return folder.name;
}

type OrganizeInput = Input<"organize_emails">;
type OrganizeTarget = { action: "archive" | "trash" | "spam" | "inbox" | "read" | "unread" | "star" | "unstar" | "folder"; folderId?: string; label: string };

async function organizeTarget(context: AgentToolContext, destination: string): Promise<OrganizeTarget> {
	if (destination.startsWith("folder:")) {
		const folderId = destination.slice("folder:".length);
		return { action: "folder", folderId, label: await folderName(context, folderId) };
	}
	const simple: Record<string, OrganizeTarget["action"]> = { archived: "archive", archive: "archive", trash: "trash", spam: "spam", inbox: "inbox", read: "read", unread: "unread", star: "star", unstar: "unstar" };
	const action = simple[destination];
	if (!action) throw new Error('The destination must be "archived", "trash", "spam", "inbox", "read", "unread", "star", "unstar" or "folder:<id>"');
	return { action, label: destination };
}

/** Received mail of this mailbox matching the request, minus what already looks the way the user asked. */
function organizeConditions(context: AgentToolContext, input: OrganizeInput, target: OrganizeTarget): SQL[] {
	const conditions: SQL[] = [eq(messages.mailboxId, context.mailboxId), draftsVisibleTo(context.user.id), eq(messages.direction, "inbound"), ne(messages.status, "draft"), ...buildSearchConditions(input.query, context.timeZone)];
	if (input.asOf) conditions.push(lte(messages.createdAt, new Date(input.asOf)));
	if (input.source === "inbox") conditions.push(eq(messages.status, "received"), isNull(messages.folderId));
	else if (input.source === "folders") conditions.push(eq(messages.status, "received"), isNotNull(messages.folderId));
	else if (input.source !== "all") conditions.push(eq(messages.status, input.source));
	if (target.action === "folder") conditions.push(or(isNull(messages.folderId), ne(messages.folderId, target.folderId!), ne(messages.status, "received"))!);
	else if (target.action === "archive") conditions.push(ne(messages.status, "archived"));
	else if (target.action === "trash") conditions.push(ne(messages.status, "trash"));
	else if (target.action === "spam") conditions.push(ne(messages.status, "spam"));
	else if (target.action === "inbox") conditions.push(or(ne(messages.status, "received"), isNotNull(messages.folderId))!);
	else if (target.action === "read") conditions.push(eq(messages.read, false));
	else if (target.action === "unread") conditions.push(eq(messages.read, true));
	else if (target.action === "star") conditions.push(eq(messages.starred, false));
	else conditions.push(eq(messages.starred, true));
	return conditions;
}

/** Checks a request and describes it for the user, without changing anything. */
async function preview(context: AgentToolContext, name: AgentChangeToolName, input: unknown): Promise<{ changes: Record<string, unknown>; emails?: (typeof messages.$inferSelect)[] }> {
	if (name === "star_emails") {
		const { emailIds, starred } = input as Input<"star_emails">;
		await requireAccess(context, true);
		return { changes: { starred }, emails: await loadEmails(context, emailIds) };
	}
	if (name === "snooze_emails") {
		const { emailIds, until } = input as Input<"snooze_emails">;
		await requireAccess(context, false, true);
		if (until !== null && !(Date.parse(until) > Date.now())) throw new Error("Choose a future snooze time");
		const emails = await loadEmails(context, emailIds);
		if (emails.some((email) => email.direction !== "inbound" || email.status !== "received")) throw new Error("Only received inbox emails can be snoozed");
		return { changes: { until }, emails };
	}
	if (name === "move_to_folder") {
		const { emailIds, folderId } = input as Input<"move_to_folder">;
		await requireAccess(context, false, true);
		const emails = await loadEmails(context, emailIds);
		if (emails.some((email) => email.direction !== "inbound")) throw new Error("Only received emails can be moved to a folder");
		return { changes: { folder: await folderName(context, folderId) }, emails };
	}
	if (name === "set_follow_up") {
		const { emailId, days } = input as Input<"set_follow_up">;
		const email = await ownMessage(context, emailId);
		if (email.direction !== "outbound" || email.status === "draft") throw new Error("Only sent emails can have a reminder");
		return { changes: { days }, emails: [email] };
	}
	if (name === "create_inbox_rule") {
		const { destination, ...rule } = input as Input<"create_inbox_rule">;
		await requireAccess(context, false, true);
		if (destination !== "spam" && destination !== "trash" && !destination.startsWith("folder:")) throw new Error('The destination must be "spam", "trash" or "folder:<id>"');
		return { changes: { ...rule, destination: destination.startsWith("folder:") ? await folderName(context, destination.slice("folder:".length)) : destination } };
	}
	if (name === "unsubscribe_sender") {
		const email = await ownMessage(context, (input as Input<"unsubscribe_sender">).emailId);
		if (email.direction !== "inbound" || email.status === "spam") throw new Error("This email cannot be unsubscribed from");
		return { changes: { sender: email.fromAddr }, emails: [email] };
	}
	if (name === "save_template") {
		await requireAccess(context, true);
		return { changes: input as Input<"save_template"> };
	}
	if (name === "create_folder") {
		await requireAccess(context, false, true);
		const { name: folder } = input as Input<"create_folder">;
		const [existing] = await getDb(context.env).select({ id: folders.id }).from(folders).where(and(eq(folders.mailboxId, context.mailboxId), eq(folders.name, folder))).limit(1);
		if (existing) throw new Error(`A folder named "${folder}" already exists (id ${existing.id}).`);
		return { changes: { folder } };
	}
	if (name === "organize_emails") {
		const organize = input as OrganizeInput;
		const target = await organizeTarget(context, organize.destination);
		await requireAccess(context, false, target.action !== "read" && target.action !== "unread" && target.action !== "star" && target.action !== "unstar");
		const db = getDb(context.env);
		const where = and(...organizeConditions(context, organize, target));
		const [{ total }] = await db.select({ total: count() }).from(messages).where(where);
		if (!total) throw new Error("No emails match this query, or they are already organized that way. Nothing to change.");
		const sample = await db.select().from(messages).where(where).orderBy(desc(messages.createdAt)).limit(8);
		return { changes: { query: organize.query, source: organize.source, destination: target.label, matching: total, willChange: Math.min(total, MAX_ORGANIZE_EMAILS) }, emails: sample };
	}
	const { emailId, text } = input as Input<"add_note">;
	return { changes: { note: text }, emails: [await ownMessage(context, emailId)] };
}

async function runMessageAction(context: AgentToolContext, emailIds: string[], change: Omit<MessageActionInput, "messageIds">) {
	const result = await applyMessageActionForUser(context.env, context.user, { ...change, messageIds: emailIds });
	if (result.skipped.length) throw new Error(`${result.skipped.length} of ${emailIds.length} emails could not be changed`);
}

/** Applies an approved proposal. Every permission is checked again, since time has passed. */
export async function applyChange(context: AgentToolContext, name: AgentChangeToolName, rawInput: unknown): Promise<void> {
	const input = changeToolSchemas[name].parse(rawInput) as unknown;
	await preview(context, name, input);
	const db = getDb(context.env);
	if (name === "star_emails") {
		const { emailIds, starred } = input as Input<"star_emails">;
		return runMessageAction(context, emailIds, { action: starred ? "star" : "unstar" });
	}
	if (name === "snooze_emails") {
		const { emailIds, until } = input as Input<"snooze_emails">;
		return runMessageAction(context, emailIds, until === null ? { action: "unsnooze" } : { action: "snooze", snoozedUntil: until });
	}
	if (name === "move_to_folder") {
		const { emailIds, folderId } = input as Input<"move_to_folder">;
		return runMessageAction(context, emailIds, { action: "folder", folderId });
	}
	if (name === "set_follow_up") {
		const { emailId, days } = input as Input<"set_follow_up">;
		if (days !== null) { await setFollowUp(context.env, { messageId: emailId, userId: context.user.id, days }); return; }
		const current = await getMessageFollowUp(context.env, context.user.id, emailId);
		if (current) await updateFollowUp(context.env, context.user.id, current.id, { action: "dismiss" });
		return;
	}
	if (name === "create_inbox_rule") {
		const rule = routingRuleSchema.parse({ ...(input as Input<"create_inbox_rule">), mailboxId: context.mailboxId });
		const { mailbox } = await requireAccess(context, false, true);
		const target = await resolveRuleTarget(db, mailbox.id, rule);
		if ("error" in target) throw new Error(target.error);
		await db.insert(routingRules).values({
			id: newId("rule"), userId: context.user.id, domainId: mailbox.domainId, scope: "mailbox",
			pattern: rule.matchValue.slice(0, 200), matchField: rule.matchField, matchOperator: rule.matchOperator, matchValue: rule.matchValue,
			action: target.action, mailboxId: mailbox.id, folderId: target.folderId, forwardTo: null, keepCopy: false, priority: 0,
		});
		return;
	}
	if (name === "save_template") {
		const { title, body } = input as Input<"save_template">;
		const sender = await mailboxSender(context);
		const { text, html } = formatAgentDraftBody(body);
		// The same shape the templates route stores: private to its author, even in a shared mailbox.
		await db.insert(messages).values({
			id: newId("msg"), userId: context.user.id, mailboxId: sender.mailboxId, direction: "outbound", fromAddr: sender.fromAddr, toAddr: "",
			subject: title, snippet: buildSnippet(text, html), textBody: text, htmlBody: html, status: "template", privateDraft: true, read: true,
		});
		return;
	}
	if (name === "add_note") {
		const { emailId, text } = input as Input<"add_note">;
		const conversation = await conversationForUser(db, context.user, emailId);
		if (!conversation) throw new Error("Email not found");
		await addConversationNote(db, conversation, context.user.id, { html: textToHtml(text) });
		return;
	}
	if (name === "create_folder") {
		const { name: folder } = input as Input<"create_folder">;
		await db.insert(folders).values({ id: newId("fld"), userId: context.user.id, mailboxId: context.mailboxId, name: folder }).onConflictDoNothing();
		return;
	}
	if (name === "organize_emails") {
		const organize = input as OrganizeInput;
		const target = await organizeTarget(context, organize.destination);
		const rows = await db.select({ id: messages.id }).from(messages).where(and(...organizeConditions(context, organize, target))).orderBy(desc(messages.createdAt)).limit(MAX_ORGANIZE_EMAILS);
		// Mail that moved on its own since the proposal is skipped, not an error.
		for (let index = 0; index < rows.length; index += 50) {
			const ids = rows.slice(index, index + 50).map((row) => row.id);
			await applyMessageActionForUser(context.env, context.user, { messageIds: ids, action: target.action, ...(target.folderId ? { folderId: target.folderId } : {}) });
		}
		return;
	}
	// Unsubscribing runs in the browser through the unsubscribe route; there is nothing to do here.
}

/** Chat only. Each call is a proposal: nothing changes until the user approves it in the panel. */
export function changeTools(context: AgentToolContext) {
	return Object.fromEntries(CHANGE_TOOL_NAMES.map((name) => [name, {
		description: `${descriptions[name]} The change is only proposed and applies after the user approves it.`,
		inputSchema: changeToolSchemas[name],
		execute: async (input: unknown) => {
			let parsed = changeToolSchemas[name].parse(input) as unknown;
			// A bulk change covers the mail that exists now, not mail that arrives before the user approves.
			if (name === "organize_emails") parsed = { ...(parsed as OrganizeInput), asOf: Date.now() };
			const { changes, emails } = await preview(context, name, parsed);
			return { action: name, status: "pending_approval", input: parsed, changes, ...(emails ? { emails: emails.map(publicMessage) } : {}) };
		},
	}]));
}
