import { z } from "zod";

const id = z.string().min(1).max(160);
const emailIds = z.array(id).min(1).max(20);

/** The most emails one organize_emails approval may change. */
export const MAX_ORGANIZE_EMAILS = 300;

const ORGANIZE_QUERY_HELP = "Search query. Words match subject and body; operators: from:, to:, subject:, is:unread, is:read, is:starred, has:attachment, category:promotions, label:<name>, after:YYYY-MM-DD, before:YYYY-MM-DD. Example: from:facebookmail.com before:2026-01-01";

/** What each change tool takes. The stored proposal is checked against these again when approved. */
export const changeToolSchemas = {
	star_emails: z.object({ emailIds, starred: z.boolean() }),
	snooze_emails: z.object({ emailIds, until: z.string().max(40).nullable().describe("ISO 8601 time with a timezone offset, in the future. null ends a snooze.") }),
	move_to_folder: z.object({ emailIds, folderId: id.describe("An id from list_folders.") }),
	set_follow_up: z.object({ emailId: id.describe("A sent email."), days: z.number().int().min(1).max(30).nullable().describe("Remind after this many days without a reply. null removes the reminder.") }),
	create_inbox_rule: z.object({
		matchField: z.enum(["email", "title", "content"]).describe("email is the sender address, title the subject."),
		matchOperator: z.enum(["contains", "exact"]).default("contains"),
		matchValue: z.string().trim().min(1).max(500),
		destination: z.string().min(1).max(200).describe('"spam", "trash" or "folder:<id from list_folders>".'),
	}),
	unsubscribe_sender: z.object({ emailId: id.describe("An email from the mailing list.") }),
	save_template: z.object({ title: z.string().trim().min(1).max(200), body: z.string().trim().min(1).max(20_000).describe("Ordinary prose, not Markdown or HTML.") }),
	add_note: z.object({ emailId: id, text: z.string().trim().min(1).max(5_000).describe("A private note on the conversation. It is never sent.") }),
	create_folder: z.object({ name: z.string().trim().min(1).max(80).describe("The new folder's name, in the user's language.") }),
	organize_emails: z.object({
		query: z.string().trim().min(1).max(300).describe(ORGANIZE_QUERY_HELP),
		source: z.enum(["inbox", "archived", "spam", "trash", "folders", "all"]).default("inbox").describe("Where to look: inbox (no folder), archived, spam, trash, folders (any custom folder) or all received mail."),
		destination: z.string().min(1).max(200).describe('What to do with every match: "archived", "trash", "spam", "inbox", "read", "unread", "star", "unstar" or "folder:<id from list_folders>".'),
		asOf: z.number().int().positive().optional().describe("Set by the system. Leave it out."),
	}),
} as const;
