"use client";

import { boxQuery, type MobileBox } from "@/components/mobile/mobile-utils";
import { postJson } from "@/components/mobile/use-mobile-data";
import { authFetch } from "@/lib/auth/client";

const PAGE = 100;
/** The bulk route takes up to 5000 ids; a box with more unread is finished by a second click. */
const MAX_IDS = 5000;
const CHUNK = 1000;

/**
 * Marks every unread message in a box (the inbox, a built-in view or a folder)
 * of one mailbox as read. Answers how many were marked, or null on failure.
 */
export async function markBoxRead(box: MobileBox, mailboxId: string): Promise<number | null> {
	const ids: string[] = [];
	for (let offset = 0; ids.length < MAX_IDS; offset += PAGE) {
		const params = new URLSearchParams({ ...boxQuery(box), read: "false", mailboxId, limit: String(PAGE), offset: String(offset) });
		const response = await authFetch(`/api/messages?${params}`).catch(() => null);
		if (!response?.ok) return null;
		const page = (await response.json()) as { messages?: Array<{ id: string }> };
		const rows = page.messages ?? [];
		ids.push(...rows.map((row) => row.id));
		if (rows.length < PAGE) break;
	}
	for (let index = 0; index < ids.length; index += CHUNK) {
		if (!(await postJson("/api/messages/bulk", { messageIds: ids.slice(index, index + CHUNK), action: "read" }))) return null;
	}
	return ids.length;
}
