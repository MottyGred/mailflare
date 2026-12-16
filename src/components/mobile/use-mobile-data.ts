"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { authFetch } from "@/lib/auth/client";
import type { Message, MessageCounts, MessageListResponse, ThreadMessage } from "@/hooks/types";

const PAGE = 30;

async function getJson<T>(url: string): Promise<T> {
	const response = await authFetch(url);
	if (!response.ok) throw new Error(`${response.status}`);
	return (await response.json()) as T;
}

export type MobileListFilter = {
	view: "inbox" | "promotions" | "search";
	unreadOnly?: boolean;
	query?: string;
};

function listUrl(filter: MobileListFilter, mailboxId: string | undefined, offset: number): string {
	const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset), group: "thread" });
	if (filter.view !== "search") params.set("status", "received");
	if (filter.view === "promotions") params.set("category", "promotions");
	if (filter.unreadOnly) params.set("read", "false");
	if (filter.query) params.set("q", filter.query);
	if (mailboxId && filter.view !== "search") params.set("mailboxId", mailboxId);
	return `/api/messages?${params}`;
}

/** One page after another of conversations for the inbox, Other or a search. */
export function useMobileMessages(filter: MobileListFilter, enabled = true) {
	const { selectedMailbox, isLoading } = useSelectedMailbox();
	const mailboxId = selectedMailbox?.id;
	const query = useInfiniteQuery({
		queryKey: ["mobile-messages", filter.view, filter.unreadOnly ?? false, filter.query ?? "", filter.view === "search" ? "" : mailboxId ?? ""],
		queryFn: ({ pageParam }) => getJson<MessageListResponse>(listUrl(filter, mailboxId, pageParam)),
		initialPageParam: 0,
		getNextPageParam: (last, pages) => {
			const loaded = pages.reduce((sum, page) => sum + (page.messages?.length ?? 0), 0);
			return (last.messages?.length ?? 0) >= PAGE && loaded < (last.total ?? Infinity) ? loaded : undefined;
		},
		enabled: enabled && !isLoading,
		staleTime: 15_000,
		refetchOnWindowFocus: true,
		refetchInterval: filter.view === "search" ? false : 60_000,
	});
	const messages: Message[] = query.data?.pages.flatMap((page) => page.messages ?? []) ?? [];
	return { ...query, messages, mailboxesLoading: isLoading };
}

export function useMobileCounts() {
	const { selectedMailbox, isLoading } = useSelectedMailbox();
	return useQuery({
		queryKey: ["mobile-counts", selectedMailbox?.id ?? ""],
		queryFn: () => getJson<{ counts: MessageCounts }>(`/api/messages/counts${selectedMailbox ? `?mailboxId=${encodeURIComponent(selectedMailbox.id)}` : ""}`).then((data) => data.counts),
		enabled: !isLoading,
		staleTime: 15_000,
		refetchInterval: 60_000,
	});
}

export function useMobileUnread(): number {
	const { data } = useMobileCounts();
	return data?.folders?.inbox?.unread ?? 0;
}

export type MobileThread = { threadId: string | null; anchor?: string; messages: ThreadMessage[] };

export function useMobileThread(messageId: string) {
	return useQuery({
		queryKey: ["mobile-thread", messageId],
		queryFn: () => getJson<MobileThread>(`/api/messages/${encodeURIComponent(messageId)}/thread`),
		staleTime: 30_000,
		retry: (count, error) => error.message !== "404" && count < 2,
	});
}

/** The body of one message, fetched when its card opens. */
export function useMobileBody(messageId: string, enabled: boolean) {
	return useQuery({
		queryKey: ["mobile-body", messageId],
		queryFn: () => getJson<{ body?: { textBody: string | null; htmlBody: string | null } }>(`/api/messages/${encodeURIComponent(messageId)}?view=body`).then((data) => data.body ?? { textBody: null, htmlBody: null }),
		enabled,
		staleTime: 5 * 60_000,
	});
}

/** Refreshes the lists and the unread badge after a change. */
export function useRefreshMail() {
	const client = useQueryClient();
	return useCallback(() => {
		void client.invalidateQueries({ queryKey: ["mobile-messages"] });
		void client.invalidateQueries({ queryKey: ["mobile-counts"] });
	}, [client]);
}

export async function postJson(url: string, body?: unknown): Promise<boolean> {
	const response = await authFetch(url, {
		method: "POST",
		headers: body === undefined ? undefined : { "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	}).catch(() => null);
	return !!response?.ok;
}
