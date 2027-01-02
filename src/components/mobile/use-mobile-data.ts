"use client";

import { useInfiniteQuery, useQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo } from "react";
import { fetchMailboxOptions, pickSelectedMailbox, SELECTED_MAILBOX_STORAGE_KEY } from "@/components/mailbox-provider-utils";
import { getClientSessionToken } from "@/lib/auth/client";
import { readMailSnapshot, writeMailSnapshot } from "./mail-snapshot";
import { setAppBadgeCount } from "@/lib/push/app-badge";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { authFetch } from "@/lib/auth/client";
import type { Message, MessageCounts, MessageListResponse, ThreadMessage } from "@/hooks/types";
import { loadRemoteContentPolicy } from "@/components/messages/use-remote-content-utils";
import { getEmailAddress } from "@/lib/email/address";
import { boxQuery, INBOX_BOX, type MobileBox } from "./mobile-utils";

const PAGE = 30;

async function getJson<T>(url: string): Promise<T> {
	const response = await authFetch(url);
	if (!response.ok) throw new Error(`${response.status}`);
	return (await response.json()) as T;
}

export type MobileListFilter = {
	view: "inbox" | "promotions" | "search";
	/** Which box "inbox" lists; the inbox itself when left out. */
	box?: MobileBox;
	unreadOnly?: boolean;
	query?: string;
};

function listUrl(filter: MobileListFilter, mailboxId: string | undefined, offset: number): string {
	const params = new URLSearchParams({ limit: String(PAGE), offset: String(offset), group: "thread" });
	if (filter.view === "promotions") {
		params.set("status", "received");
		params.set("category", "promotions");
	} else if (filter.view !== "search") {
		for (const [key, value] of Object.entries(boxQuery(filter.box ?? INBOX_BOX))) params.set(key, value);
	}
	if (filter.unreadOnly) params.set("read", "false");
	if (filter.query) params.set("q", filter.query);
	if (mailboxId && filter.view !== "search") params.set("mailboxId", mailboxId);
	return `/api/messages?${params}`;
}

function messagesKey(filter: MobileListFilter, mailboxId: string | undefined) {
	return ["mobile-messages", filter.view, filter.view === "inbox" ? `${filter.box?.kind ?? "system"}:${filter.box?.id ?? "inbox"}` : "", filter.unreadOnly ?? false, filter.query ?? "", filter.view === "search" ? "" : mailboxId ?? ""] as const;
}

function nextOffset(last: MessageListResponse, pages: MessageListResponse[]): number | undefined {
	const loaded = pages.reduce((sum, page) => sum + (page.messages?.length ?? 0), 0);
	return (last.messages?.length ?? 0) >= PAGE && loaded < (last.total ?? Infinity) ? loaded : undefined;
}

/** Only the plain inbox of a mailbox is kept on the device; other boxes and filters load when opened. */
function keepsSnapshot(filter: MobileListFilter): boolean {
	return filter.view === "inbox" && (filter.box ?? INBOX_BOX).kind === "system" && (filter.box ?? INBOX_BOX).id === "inbox" && !filter.unreadOnly && !filter.query;
}

function snapshotData(mailboxId: string): { data: InfiniteData<MessageListResponse, number>; at: number } | null {
	const snapshot = readMailSnapshot<MessageListResponse>(mailboxId);
	return snapshot ? { data: { pages: [snapshot.page], pageParams: [0] }, at: snapshot.at } : null;
}

/**
 * One page after another of conversations for the inbox, Other or a search.
 * The inbox opens on the copy kept on the device and refreshes behind it. New
 * mail arrives through the realtime connection (useLiveMailRefresh), so the
 * lists do not poll.
 */
export function useMobileMessages(filter: MobileListFilter, enabled = true) {
	const { selectedMailbox, isLoading } = useSelectedMailbox();
	const mailboxId = selectedMailbox?.id;
	const snapshotted = keepsSnapshot(filter);
	// Read once per mailbox; the query keeps it from there.
	const snapshot = useMemo(() => (snapshotted && mailboxId ? snapshotData(mailboxId) : null), [snapshotted, mailboxId]);
	const query = useInfiniteQuery({
		queryKey: messagesKey(filter, mailboxId),
		queryFn: ({ pageParam }) => getJson<MessageListResponse>(listUrl(filter, mailboxId, pageParam)),
		initialPageParam: 0,
		getNextPageParam: nextOffset,
		initialData: snapshot?.data,
		initialDataUpdatedAt: snapshot?.at,
		enabled: enabled && !isLoading,
		staleTime: 15_000,
		refetchOnMount: true,
	});
	const firstPage = query.data?.pages[0];
	const updatedAt = query.dataUpdatedAt;
	useEffect(() => {
		// Only what the server sent is saved, not the copy the list opened on.
		if (firstPage && snapshotted && mailboxId && updatedAt !== snapshot?.at) writeMailSnapshot(mailboxId, firstPage, updatedAt);
	}, [firstPage, snapshotted, mailboxId, updatedAt, snapshot]);
	const messages: Message[] = query.data?.pages.flatMap((page) => page.messages ?? []) ?? [];
	return { ...query, messages, mailboxesLoading: isLoading };
}

let warmed = false;

/**
 * Starts the mailbox list and the first inbox page while the sign-in check is
 * still running, instead of one after the other, so a cold start waits for one
 * round trip less. Only once per page load and only with a stored session.
 */
export function warmUpMailView(client: QueryClient): void {
	if (warmed || typeof window === "undefined" || !getClientSessionToken()) return;
	warmed = true;
	void fetchMailboxOptions(false, true).then((items) => {
		const mailbox = pickSelectedMailbox(items, localStorage.getItem(SELECTED_MAILBOX_STORAGE_KEY));
		if (!mailbox) return;
		const filter: MobileListFilter = { view: "inbox", box: INBOX_BOX };
		const queryKey = messagesKey(filter, mailbox.id);
		// The copy on the device goes in first, so the list shows it while the fresh page loads.
		const snapshot = snapshotData(mailbox.id);
		if (snapshot && client.getQueryData(queryKey) === undefined) client.setQueryData(queryKey, snapshot.data, { updatedAt: snapshot.at });
		return client.prefetchInfiniteQuery({
			queryKey,
			queryFn: ({ pageParam }) => getJson<MessageListResponse>(listUrl(filter, mailbox.id, pageParam)),
			initialPageParam: 0,
			getNextPageParam: nextOffset,
			staleTime: 15_000,
		});
	}).catch(() => undefined);
}

/**
 * The realtime connection (useMessagePolling) announces new and changed mail;
 * the phone and desktop views refresh their lists and counts then, a little
 * batched, instead of asking the server every minute.
 */
export function useLiveMailRefresh(): void {
	const client = useQueryClient();
	useEffect(() => {
		let timer: number | null = null;
		const onChange = (event: Event) => {
			if ((event as CustomEvent<{ localOnly?: boolean } | undefined>).detail?.localOnly) return;
			if (timer) window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				timer = null;
				void client.invalidateQueries({ queryKey: ["mobile-messages"] });
				void client.invalidateQueries({ queryKey: ["mobile-counts"] });
				void client.invalidateQueries({ queryKey: ["mobile-thread"] });
				void client.invalidateQueries({ queryKey: ["mobile-delivery"] });
			}, 300);
		};
		window.addEventListener("mailflare:messages-changed", onChange);
		return () => {
			window.removeEventListener("mailflare:messages-changed", onChange);
			if (timer) window.clearTimeout(timer);
		};
	}, [client]);
}

export function useMobileCounts() {
	const { selectedMailbox, isLoading } = useSelectedMailbox();
	return useQuery({
		queryKey: ["mobile-counts", selectedMailbox?.id ?? ""],
		queryFn: () => getJson<{ counts: MessageCounts }>(`/api/messages/counts${selectedMailbox ? `?mailboxId=${encodeURIComponent(selectedMailbox.id)}` : ""}`).then((data) => data.counts),
		enabled: !isLoading,
		staleTime: 15_000,
		refetchOnMount: true,
	});
}

/**
 * Keeps the installed app's icon badge equal to the unread mail in every
 * inbox the account can open (what the service worker sets on new mail), so
 * reading or marking mail here clears it, also when another mailbox is open.
 */
export function useAppBadgeSync(): void {
	const { isLoading } = useSelectedMailbox();
	const supported = typeof navigator !== "undefined" && "setAppBadge" in navigator;
	const { data } = useQuery({
		queryKey: ["mobile-counts", "__all__"],
		queryFn: () => getJson<{ counts: MessageCounts }>("/api/messages/counts").then((result) => result.counts),
		enabled: supported && !isLoading,
		staleTime: 15_000,
		// Only the icon badge needs it: the opening does not wait for it.
		meta: { background: true },
	});
	const unread = data?.folders?.inbox?.unread;
	useEffect(() => {
		if (typeof unread === "number") setAppBadgeCount(unread);
	}, [unread]);
}

export function useMobileUnread(): number {
	const { data } = useMobileCounts();
	return data?.folders?.inbox?.unread ?? 0;
}

export type MobileThread = { threadId: string | null; anchor?: string; messages: ThreadMessage[] };

function threadQuery(messageId: string) {
	return {
		queryKey: ["mobile-thread", messageId],
		queryFn: () => getJson<MobileThread>(`/api/messages/${encodeURIComponent(messageId)}/thread`),
		staleTime: 30_000,
	};
}

type MessageBody = { textBody: string | null; htmlBody: string | null };

function bodyQuery(messageId: string) {
	return {
		queryKey: ["mobile-body", messageId],
		queryFn: () => getJson<{ body?: MessageBody }>(`/api/messages/${encodeURIComponent(messageId)}?view=body`).then((data) => data.body ?? { textBody: null, htmlBody: null }),
		staleTime: 5 * 60_000,
	};
}

export function useMobileThread(messageId: string) {
	return useQuery({
		...threadQuery(messageId),
		retry: (count, error) => error.message !== "404" && count < 2,
	});
}

/** The body of one message, fetched when its card opens. */
export function useMobileBody(messageId: string, enabled: boolean) {
	return useQuery({ ...bodyQuery(messageId), enabled });
}

/**
 * Starts loading what a click is about to need. A conversation fetches its messages, the newest
 * body and the sender's remote content setting side by side instead of one after another.
 * Anything still fresh is not asked for again.
 */
export function usePrefetchMail() {
	const client = useQueryClient();
	const { selectedMailbox } = useSelectedMailbox();
	const mailboxId = selectedMailbox?.id;
	const conversation = useCallback((message: Message) => {
		if (message.status === "draft") return;
		void client.prefetchQuery(threadQuery(message.id));
		void client.prefetchQuery(bodyQuery(message.id));
		void loadRemoteContentPolicy(getEmailAddress(message.fromAddr).toLowerCase()).catch(() => undefined);
	}, [client]);
	const box = useCallback((target: MobileBox) => {
		if (!mailboxId) return;
		const filter: MobileListFilter = { view: "inbox", box: target };
		void client.prefetchInfiniteQuery({
			queryKey: messagesKey(filter, mailboxId),
			queryFn: ({ pageParam }) => getJson<MessageListResponse>(listUrl(filter, mailboxId, pageParam)),
			initialPageParam: 0,
			getNextPageParam: nextOffset,
			staleTime: 15_000,
		});
	}, [client, mailboxId]);
	return { conversation, box };
}

/** The list row of a message, from any list already loaded: what is known of a conversation before it arrives. */
export function useListedMessage(messageId: string): Message | null {
	const client = useQueryClient();
	return useMemo(() => {
		for (const [, data] of client.getQueriesData<InfiniteData<MessageListResponse, number>>({ queryKey: ["mobile-messages"] })) {
			for (const page of data?.pages ?? []) {
				const found = page.messages?.find((message) => message.id === messageId);
				if (found) return found;
			}
		}
		return null;
	}, [client, messageId]);
}

/** Refreshes the lists and the unread badge after a change. */
export function useRefreshMail() {
	const client = useQueryClient();
	return useCallback(() => {
		void client.invalidateQueries({ queryKey: ["mobile-messages"] });
		void client.invalidateQueries({ queryKey: ["mobile-counts"] });
	}, [client]);
}

export type MobileFolder = { id: string; mailboxId: string; name: string; color: string };

/** The open mailbox's folders, by name. */
export function useMobileFolders() {
	const { selectedMailbox, isLoading } = useSelectedMailbox();
	const mailboxId = selectedMailbox?.id ?? "";
	return useQuery({
		queryKey: ["mobile-folders", mailboxId],
		queryFn: () => getJson<{ folders?: MobileFolder[] }>(`/api/folders?mailboxId=${encodeURIComponent(mailboxId)}`)
			.then((data) => [...(data.folders ?? [])].sort((a, b) => a.name.localeCompare(b.name))),
		enabled: !isLoading && !!mailboxId,
		staleTime: 60_000,
	});
}

/** Creates a folder in a mailbox; answers the new folder, or an error code the sheet can name. */
export async function createFolder(mailboxId: string, name: string, color: string): Promise<MobileFolder | "exists" | "failed"> {
	const response = await authFetch("/api/folders", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ mailboxId, name, color }),
	}).catch(() => null);
	if (response?.status === 409) return "exists";
	if (!response?.ok) return "failed";
	if (typeof window !== "undefined") window.dispatchEvent(new Event("mailflare:folders-changed"));
	return (await response.json()) as MobileFolder;
}

export async function postJson(url: string, body?: unknown): Promise<boolean> {
	const response = await authFetch(url, {
		method: "POST",
		headers: body === undefined ? undefined : { "content-type": "application/json" },
		body: body === undefined ? undefined : JSON.stringify(body),
	}).catch(() => null);
	return !!response?.ok;
}
