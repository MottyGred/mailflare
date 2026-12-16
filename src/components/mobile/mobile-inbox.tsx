"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { Inbox, MailPlus, RefreshCw } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getMailboxAddress } from "@/components/mailbox-selector-utils";
import { Button, EmptyState, IconButton, Spinner } from "@/design-system";
import { getUserTimeZone } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import { MobileAccountMenu } from "./mobile-account-menu";
import { MobileMessageRow } from "./mobile-message-row";
import { groupByDay } from "./mobile-utils";
import { useMobileActions } from "./use-mobile-actions";
import { useMobileCounts, useMobileMessages } from "./use-mobile-data";
import { usePullToRefresh } from "./use-pull-to-refresh";

const GROUP_LABEL = {
	today: "mobile.group.today",
	yesterday: "mobile.group.yesterday",
	week: "mobile.group.week",
	older: "mobile.group.older",
} as const;

/** Mail tab: the inbox as conversations, grouped by day, with Focused / Other when the mailbox sorts promotions. */
export function MobileInbox() {
	const { t } = useLanguage();
	const { openComposer } = useCompose();
	const { selectedMailbox } = useSelectedMailbox();
	const { data: counts } = useMobileCounts();
	const promotionsOn = !!selectedMailbox && !!counts?.promotionModes?.[selectedMailbox.id];
	const [tab, setTab] = useState<"inbox" | "promotions">("inbox");
	const view = promotionsOn ? tab : "inbox";
	const [unreadOnly, setUnreadOnly] = useState(false);
	const list = useMobileMessages({ view, unreadOnly });
	const { toggleStar, archiveRow } = useMobileActions();
	const [now, setNow] = useState(() => new Date());
	const scroller = useRef<HTMLDivElement>(null);
	const sentinel = useRef<HTMLDivElement>(null);
	const pull = usePullToRefresh(scroller, async () => {
		setNow(new Date());
		await list.refetch();
	});

	const groups = useMemo(() => groupByDay(list.messages, now, getUserTimeZone()), [list.messages, now]);
	const unread = counts?.folders?.[view === "promotions" ? "promotions" : "inbox"]?.unread ?? 0;

	const { hasNextPage, isFetchingNextPage, fetchNextPage } = list;
	useEffect(() => {
		const node = sentinel.current;
		if (!node || !hasNextPage) return;
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
		}, { root: scroller.current, rootMargin: "400px" });
		observer.observe(node);
		return () => observer.disconnect();
	}, [hasNextPage, isFetchingNextPage, fetchNextPage]);

	let rowIndex = 0;
	return (
		<div className="relative flex min-h-0 flex-1 flex-col">
			<header className="shrink-0 bg-canvas px-4 pt-3 pb-2">
				<div className="flex items-center gap-3">
					<img src="/api/branding/icon" alt="" className="h-9 w-9 rounded-xl" />
					<div className="min-w-0 flex-1">
						<h1 className="mobile-display truncate text-2xl font-semibold text-fg">{t(view === "promotions" ? "mobile.inbox.other" : "mobile.inbox.title")}</h1>
						<p className="truncate text-xs text-fg-muted">
							{selectedMailbox ? getMailboxAddress(selectedMailbox) : ""}
							{unread > 0 && <> · <span className="font-semibold text-accent">{t("mobile.inbox.unreadCount", { count: unread })}</span></>}
						</p>
					</div>
					<MobileAccountMenu />
				</div>
				<div className="mt-3 flex items-center gap-2">
					{promotionsOn && (
						<div role="tablist" className="flex rounded-full bg-surface-muted p-1">
							{(["inbox", "promotions"] as const).map((value) => (
								<Button
									key={value}
									role="tab"
									aria-selected={tab === value}
									variant="ghost"
									size="sm"
									onClick={() => setTab(value)}
									className={cn("rounded-full px-4 transition-colors duration-200", tab === value ? "bg-surface text-fg shadow-sm hover:bg-surface" : "text-fg-muted hover:bg-transparent")}
								>
									{t(value === "inbox" ? "mobile.inbox.focused" : "mobile.inbox.other")}
								</Button>
							))}
						</div>
					)}
					<Button
						variant="outline"
						size="sm"
						aria-pressed={unreadOnly}
						onClick={() => setUnreadOnly((value) => !value)}
						className={cn("rounded-full px-3 transition-colors duration-200", unreadOnly && "border-accent bg-accent-tint text-accent hover:bg-accent-selected")}
					>
						{t("mobile.inbox.unreadOnly")}
					</Button>
					<IconButton aria-label={t("mobile.inbox.refresh")} onClick={() => { setNow(new Date()); void list.refetch(); }} className="ml-auto">
						<RefreshCw className={cn("h-5 w-5", list.isRefetching && "animate-spin")} />
					</IconButton>
				</div>
			</header>

			<div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-24" {...pull.handlers}>
				{pull.distance > 0 && (
					<div className="flex justify-center py-2 text-accent" aria-hidden>
						<RefreshCw className={cn("h-5 w-5 transition-transform", pull.ready && "rotate-180")} />
					</div>
				)}
				{list.isLoading || list.mailboxesLoading ? (
					<div className="flex justify-center py-12"><Spinner size="lg" /></div>
				) : list.isError ? (
					<EmptyState className="py-12">
						<p>{t("mobile.loadError")}</p>
						<Button size="sm" className="mt-3" onClick={() => void list.refetch()}>{t("mobile.retry")}</Button>
					</EmptyState>
				) : list.messages.length === 0 ? (
					<EmptyState className="mobile-rise flex flex-col items-center gap-3 py-16">
						<span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-tint text-accent"><Inbox className="h-8 w-8" /></span>
						<p className="text-base font-medium text-fg">{t(unreadOnly ? "mobile.inbox.emptyUnread" : "mobile.inbox.empty")}</p>
					</EmptyState>
				) : (
					groups.map((group, groupIndex) => (
						<section key={`${group.group}-${groupIndex}`} aria-label={t(GROUP_LABEL[group.group])}>
							<h2 className="sticky top-0 z-10 bg-canvas px-4 pt-3 pb-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t(GROUP_LABEL[group.group])}</h2>
							<ul className="mx-2 divide-y divide-line-subtle overflow-hidden rounded-2xl bg-surface shadow-sm">
								{group.items.map((message) => (
									<MobileMessageRow key={message.id} message={message} now={now} index={rowIndex++} onToggleStar={toggleStar} onArchive={archiveRow} />
								))}
							</ul>
						</section>
					))
				)}
				<div ref={sentinel} className="flex justify-center py-4">{isFetchingNextPage && <Spinner />}</div>
			</div>

			<Button
				onClick={() => openComposer()}
				className="mobile-pop absolute right-4 bottom-4 h-14 gap-2 rounded-2xl px-5 text-base shadow-lg"
			>
				<MailPlus className="h-5 w-5" />
				{t("mobile.compose")}
			</Button>
		</div>
	);
}
