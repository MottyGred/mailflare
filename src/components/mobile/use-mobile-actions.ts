"use client";

import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { useCallback } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import type { Message, MessageListResponse } from "@/hooks/types";
import { postJson, useRefreshMail } from "./use-mobile-data";

type ListCache = InfiniteData<MessageListResponse, number>;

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

	/** Archives or deletes every message the row stands for; Undo puts them back in the inbox. */
	const move = useCallback(async (ids: string[], action: "archive" | "trash", rowId?: string) => {
		if (rowId) patchRows(new Set([rowId]), () => null);
		const ok = await postJson("/api/messages/bulk", { messageIds: ids, action });
		if (!ok) {
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
			refresh();
			return false;
		}
		showNotice(t(action === "archive" ? "mobile.thread.archived" : "mobile.thread.trashed"), {
			tone: "success",
			durationMs: 5000,
			actions: [{
				label: t("mobile.thread.undo"),
				onClick: async () => {
					await postJson("/api/messages/bulk", { messageIds: ids, action: "inbox" });
					refresh();
				},
			}],
		});
		refresh();
		return true;
	}, [patchRows, refresh, showNotice, t]);

	const archiveRow = useCallback((message: Message) => move(rowIds(message), "archive", message.id), [move]);

	return { toggleStar, archiveRow, move };
}
