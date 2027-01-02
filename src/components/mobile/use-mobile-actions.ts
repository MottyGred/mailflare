"use client";

import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useCallback } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import type { Message, MessageListResponse } from "@/hooks/types";
import type { MobileBox } from "./mobile-utils";
import { authFetch } from "@/lib/auth/client";
import { postJson, useRefreshMail } from "./use-mobile-data";

type ListCache = InfiniteData<MessageListResponse, number>;
export type MoveAction = "archive" | "trash" | "inbox" | "spam" | "folder";

const MOVED_KEY = {
	archive: "mobile.thread.archived",
	trash: "mobile.thread.trashed",
	inbox: "mobile.folders.movedInbox",
	spam: "mobile.folders.movedSpam",
} as const;

function rowIds(message: Message): string[] {
	return message.threadMessageIds?.length ? message.threadMessageIds : [message.id];
}

/** Star, archive and delete for list rows and open conversations, with Undo on the toast. */
export function useMobileActions() {
	const client = useQueryClient();
	const refresh = useRefreshMail();
	const { showNotice } = useCompose();
	const { t } = useLanguage();

	const patchRows = useCallback((ids: Set<string>, patch: (message: Message) => Message | null) => {
		client.setQueriesData<ListCache>({ queryKey: ["mobile-messages"] }, (data) => data && {
			...data,
			pages: data.pages.map((page) => ({
				...page,
				messages: (page.messages ?? []).flatMap((message) => {
					if (!ids.has(message.id)) return [message];
					const next = patch(message);
					return next ? [next] : [];
				}),
			})),
		});
	}, [client]);

	const toggleStar = useCallback(async (message: Message) => {
		const starred = !message.starred;
		patchRows(new Set([message.id]), (row) => ({ ...row, starred }));
		const ok = await postJson(`/api/messages/${encodeURIComponent(message.id)}/star`);
		if (!ok) {
			patchRows(new Set([message.id]), (row) => ({ ...row, starred: !starred }));
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		}
		void client.invalidateQueries({ queryKey: ["mobile-thread"] });
		return ok ? starred : !starred;
	}, [client, patchRows, showNotice, t]);

	/**
	 * Archives, deletes, files in a folder or puts back in the inbox every message the row
	 * stands for. Undo sends them back with `undo` (the inbox unless told otherwise).
	 */
	const move = useCallback(async (ids: string[], action: MoveAction, options: { rowId?: string; folder?: { id: string; name: string }; undo?: MoveAction | null } = {}) => {
		if (options.rowId) patchRows(new Set([options.rowId]), () => null);
		const ok = await postJson("/api/messages/bulk", { messageIds: ids, action, ...(action === "folder" && options.folder ? { folderId: options.folder.id } : {}) });
		if (!ok) {
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
			refresh();
			return false;
		}
		const undo = options.undo === undefined ? "inbox" : options.undo;
		const message = action === "folder"
			? t("mobile.folders.movedTo", { name: options.folder?.name ?? "" })
			: t(MOVED_KEY[action]);
		showNotice(message, {
			tone: "success",
			durationMs: 5000,
			actions: undo ? [{
				label: t("mobile.thread.undo"),
				onClick: async () => {
					await postJson("/api/messages/bulk", { messageIds: ids, action: undo });
					refresh();
				},
			}] : [],
		});
		refresh();
		return true;
	}, [patchRows, refresh, showNotice, t]);

	const archiveRow = useCallback((message: Message) => move(rowIds(message), "archive", { rowId: message.id }), [move]);

	/** Puts an archived, spam or deleted row back in the inbox; Undo returns it to where it was. */
	const restoreRow = useCallback((message: Message, from: "archived" | "spam" | "trash") => move(rowIds(message), "inbox", { rowId: message.id, undo: from === "archived" ? "archive" : from }), [move]);

	/** Moves a list row where the move sheet says (a folder, the inbox, archive, spam or trash). */
	const moveRow = useCallback((message: Message, target: MobileBox) => {
		const ids = rowIds(message);
		if (target.kind === "folder") return move(ids, "folder", { rowId: message.id, folder: { id: target.id, name: target.name } });
		if (target.id === "archived") return move(ids, "archive", { rowId: message.id });
		if (target.id === "spam" || target.id === "trash") return move(ids, target.id, { rowId: message.id });
		return move(ids, "inbox", { rowId: message.id, undo: null });
	}, [move]);

	/** Marks the row read or unread in place. */
	const toggleRead = useCallback(async (message: Message) => {
		const unread = message.threadUnread != null ? message.threadUnread > 0 : !message.read;
		const ids = rowIds(message);
		patchRows(new Set([message.id]), (row) => ({ ...row, read: unread, threadUnread: unread ? 0 : Math.max(1, ids.length) }));
		const ok = await postJson("/api/messages/bulk", { messageIds: ids, action: unread ? "read" : "unread" });
		if (!ok) showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		refresh();
	}, [patchRows, refresh, showNotice, t]);

	/**
	 * Marks an opened conversation read. Its row changes at once and only the counts are asked for
	 * again; the lists already show the result, so they are not downloaded a second time.
	 */
	const markOpened = useCallback(async (ids: string[]) => {
		const opened = new Set(ids);
		client.setQueriesData<ListCache>({ queryKey: ["mobile-messages"] }, (data) => data && {
			...data,
			pages: data.pages.map((page) => ({
				...page,
				messages: (page.messages ?? []).map((message) => rowIds(message).some((id) => opened.has(id)) ? { ...message, read: true, threadUnread: message.threadUnread == null ? message.threadUnread : 0 } : message),
			})),
		});
		const ok = await postJson("/api/messages/bulk", { messageIds: ids, action: "read" });
		if (!ok) return refresh();
		void client.invalidateQueries({ queryKey: ["mobile-counts"] });
	}, [client, refresh]);

	/**
	 * Deletes a draft row for good, like the composer's Delete draft button. Drafts never go
	 * through Trash: putting one back would file it as received mail, so there is no Undo.
	 */
	const deleteDraftRow = useCallback(async (message: Message) => {
		patchRows(new Set([message.id]), () => null);
		const results = await Promise.all(rowIds(message).map((id) => authFetch(`/api/drafts/${encodeURIComponent(id)}`, { method: "DELETE" })
			.then((response) => response.ok || response.status === 404)
			.catch(() => false)));
		const ok = results.every(Boolean);
		showNotice(t(ok ? "mobile.drafts.deleted" : "mobile.thread.actionFailed"), { tone: ok ? "success" : "error" });
		refresh();
		return ok;
	}, [patchRows, refresh, showNotice, t]);

	return { toggleStar, markOpened, archiveRow, restoreRow, toggleRead, moveRow, move, deleteDraftRow };
}
