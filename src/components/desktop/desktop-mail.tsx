"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCompose } from "@/components/compose/compose-context";
import { Archive, BrandCalendar, Download, Folder, FolderInput, FolderPlus, Inbox, Mail, MailCheck, MailOpen, MailPlus, RefreshCw, Search, Settings, Trash2, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getMailboxAddress } from "@/components/mailbox-selector-utils";
import { MobileAccountMenu } from "@/components/mobile/mobile-account-menu";
import { MobileCalendar } from "@/components/mobile/mobile-calendar";
import { FolderRow, folderBox, MobileFolderSheet, NewFolderForm, SYSTEM_BOX_ICON, SYSTEM_BOX_LABEL } from "@/components/mobile/mobile-folder-sheet";
import { MobileMessageRow } from "@/components/mobile/mobile-message-row";
import { MobileThread } from "@/components/mobile/mobile-thread";
import { groupByDay, INBOX_BOX, isUndelivered, leftSwipeAction, MOBILE_SYSTEM_BOXES, parseStoredBox, sameBox, type MobileBox, type MobileSystemBox } from "@/components/mobile/mobile-utils";
import { MailAssistantButton } from "@/components/agent/mail-assistant";
import { useMobileActions } from "@/components/mobile/use-mobile-actions";
import { useDeliveryFailures } from "@/components/mobile/use-delivery-failures";
import { postJson, useMobileCounts, useMobileFolders, useMobileMessages, usePrefetchMail, useRefreshMail } from "@/components/mobile/use-mobile-data";
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EmptyState, IconButton, Input, SkeletonRows, Spinner, Tooltip } from "@/design-system";
import type { Message } from "@/hooks/types";
import { getUserTimeZone } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import { DESKTOP_PATH, desktopHref, desktopMessageId, parseMailto, rangeBetween } from "./desktop-utils";
import { prepareNewDraft } from "@/components/message-actions/utils";
import { markBoxRead } from "./mark-box-read";
import { useInstallPrompt } from "./use-install-prompt";
import { useListMotion } from "./use-list-motion";

const GROUP_LABEL = {
	today: "mobile.group.today",
	yesterday: "mobile.group.yesterday",
	week: "mobile.group.week",
	older: "mobile.group.older",
} as const;

const BOX_KEY = "adesign-mail:desktop-box";

function storedBox(): MobileBox {
	if (typeof window === "undefined") return INBOX_BOX;
	try {
		return parseStoredBox(sessionStorage.getItem(BOX_KEY));
	} catch {
		return INBOX_BOX;
	}
}

type Section = "mail" | "calendar";

/**
 * Changes only what the address says after /escritorio (?id=, ?settings=). The screen is the same
 * page, so this skips the trip to the server that router.replace makes and the click shows at once.
 */
function setAddress(href: string): void {
	window.history.replaceState(null, "", href);
}

/** Left column: compose, the built-in views, the mailbox's folders, calendar, and the account at the bottom. */
function Sidebar({ section, box, onSection, onBox }: {
	section: Section;
	box: MobileBox;
	onSection: (section: Section) => void;
	onBox: (box: MobileBox) => void;
}) {
	const { t } = useLanguage();
	const { openComposer } = useCompose();
	const { selectedMailbox } = useSelectedMailbox();
	const { data: counts } = useMobileCounts();
	const folders = useMobileFolders();
	const [creating, setCreating] = useState(false);
	const installPrompt = useInstallPrompt();
	const refresh = useRefreshMail();
	const prefetch = usePrefetchMail();
	const { showNotice } = useCompose();
	// Right-click menu on a box: where it opens and which box it is for.
	const [menu, setMenu] = useState<{ box: MobileBox; label: string; x: number; y: number } | null>(null);
	const [marking, setMarking] = useState(false);

	function openMenu(target: MobileBox, label: string) {
		return (event: React.MouseEvent) => {
			event.preventDefault();
			setMenu({ box: target, label, x: event.clientX, y: event.clientY });
		};
	}

	async function markAllRead(target: MobileBox, label: string) {
		if (!selectedMailbox) return;
		setMarking(true);
		const count = await markBoxRead(target, selectedMailbox.id);
		setMarking(false);
		if (count === null) return showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		showNotice(count ? t("desktop.folders.markedRead", { count, name: label }) : t("desktop.folders.nothingUnread", { name: label }), { tone: "success" });
		refresh();
	}

	const countFor = (id: MobileSystemBox) => {
		if (!counts?.folders) return 0;
		if (id === "inbox") return counts.folders.inbox?.unread ?? 0;
		if (id === "spam") return counts.folders.spam?.unread ?? 0;
		if (id === "drafts") return counts.folders.drafts?.total ?? 0;
		return 0;
	};

	return (
		<aside className="flex min-h-0 flex-col border-r border-line-subtle bg-canvas">
			<div className="flex items-center gap-3 px-4 pt-4 pb-3">
				<img src="/api/branding/icon" alt="" className="h-9 w-9 rounded-xl" />
				<span className="mobile-display truncate text-lg font-semibold text-fg">MailDesign</span>
			</div>
			<div className="px-3 pb-3">
				<Button onClick={() => openComposer()} className="h-12 w-full gap-2 rounded-2xl text-base shadow-sm">
					<MailPlus className="h-5 w-5" />
					{t("mobile.compose")}
				</Button>
			</div>

			<nav aria-label={t("mobile.folders.title")} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
				<ul className="space-y-0.5">
					{MOBILE_SYSTEM_BOXES.map((id) => {
						const target: MobileBox = { kind: "system", id };
						return (
							<FolderRow
								dense
								key={id}
								icon={SYSTEM_BOX_ICON[id]}
								label={t(SYSTEM_BOX_LABEL[id])}
								count={countFor(id)}
								selected={section === "mail" && sameBox(box, target)}
								onClick={() => onBox(target)}
								onIntent={() => prefetch.box(target)}
								onContextMenu={id === "drafts" || id === "sent" ? undefined : openMenu(target, t(SYSTEM_BOX_LABEL[id]))}
							/>
						);
					})}
					<FolderRow dense icon={BrandCalendar} label={t("mobile.nav.calendar")} selected={section === "calendar"} onClick={() => onSection("calendar")} />
				</ul>

				<h3 className="mt-4 px-3 pb-1 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.folders.mine")}</h3>
				{folders.isLoading ? (
					<div className="flex justify-center py-3"><Spinner /></div>
				) : (folders.data?.length ?? 0) === 0 && !creating ? (
					<p className="px-3 pb-1 text-sm text-fg-muted">{t("mobile.folders.none")}</p>
				) : (
					<ul className="space-y-0.5">
						{folders.data?.map((folder) => {
							const target = folderBox(folder);
							return (
								<FolderRow
								dense
									key={folder.id}
									icon={Folder}
									iconColor={folder.color}
									label={folder.name}
									count={counts?.customFolders?.[folder.id]?.unread}
									selected={section === "mail" && sameBox(box, target)}
									onClick={() => onBox(target)}
									onIntent={() => prefetch.box(target)}
									onContextMenu={openMenu(target, folder.name)}
								/>
							);
						})}
					</ul>
				)}
				<div className="px-1 pt-2">
					{creating ? (
						<NewFolderForm onCreated={(folder) => { setCreating(false); onBox(folderBox(folder)); }} onCancel={() => setCreating(false)} />
					) : (
						<Button variant="ghost" onClick={() => setCreating(true)} disabled={!selectedMailbox} className="h-10 w-full justify-start gap-3 rounded-xl px-3 text-sm font-normal text-accent hover:bg-accent-tint">
							<FolderPlus className="h-5 w-5" />
							{t("mobile.folders.new")}
						</Button>
					)}
				</div>
			</nav>

			<DropdownMenu open={!!menu} onOpenChange={(open) => { if (!open) setMenu(null); }}>
				<DropdownMenuTrigger asChild>
					{/* Zero-size anchor at the pointer, so the menu opens where the right-click was. */}
					<span aria-hidden className="pointer-events-none fixed h-0 w-0" style={menu ? { left: menu.x, top: menu.y } : undefined} />
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="min-w-56">
					<DropdownMenuItem disabled={marking || !menu} onSelect={() => { if (menu) void markAllRead(menu.box, menu.label); }}>
						<MailCheck className="h-4 w-4" />
						{t("desktop.folders.markAllRead")}
					</DropdownMenuItem>
					<DropdownMenuItem onSelect={() => { if (menu) onBox(menu.box); }}>
						<Folder className="h-4 w-4" />
						{t("desktop.folders.open")}
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>

			<div className="space-y-1 border-t border-line-subtle p-2">
				{installPrompt.available && !installPrompt.installed && (
					<Button variant="ghost" onClick={() => void installPrompt.install()} className="h-10 w-full justify-start gap-3 rounded-xl px-3 text-sm font-medium text-accent hover:bg-accent-tint">
						<Download className="h-5 w-5" />
						{t("desktop.install")}
					</Button>
				)}
				<div className="flex gap-1">
					<Button variant="ghost" onClick={() => setAddress(desktopHref(desktopMessageId(window.location.search), "?settings=appearance"))} className="h-10 flex-1 justify-start gap-2 rounded-xl px-3 text-sm font-normal text-fg-secondary hover:bg-surface-muted">
						<Settings className="h-5 w-5" />
						{t("mobile.account.settings")}
					</Button>
				</div>
				<MobileAccountMenu home="/escritorio" trigger="row" fullVersion={false} />
			</div>
		</aside>
	);
}

/** Middle column: search, the open box's conversations grouped by day, Focused / Other for the inbox. */
function MessageList({ box, selectedId, onOpen }: {
	box: MobileBox;
	selectedId: string | null;
	onOpen: (message: Message) => void;
}) {
	const { t } = useLanguage();
	const { selectedMailbox } = useSelectedMailbox();
	const { data: counts } = useMobileCounts();
	const isInbox = box.kind === "system" && box.id === "inbox";
	const promotionsOn = !!selectedMailbox && !!counts?.promotionModes?.[selectedMailbox.id];
	const [tab, setTab] = useState<"inbox" | "promotions">("inbox");
	const [unreadOnly, setUnreadOnly] = useState(false);
	const [draft, setDraft] = useState("");
	const [query, setQuery] = useState("");
	const searching = query.trim().length > 0;
	const view = searching ? "search" : promotionsOn && isInbox ? tab : "inbox";
	const list = useMobileMessages({ view, box, unreadOnly, query: searching ? query.trim() : undefined });
	const failures = useDeliveryFailures(list.messages);
	const { toggleStar, archiveRow, restoreRow, deleteDraftRow, moveRow, move } = useMobileActions();
	const refresh = useRefreshMail();
	const { showNotice } = useCompose();
	const prefetch = usePrefetchMail();
	const swipeLeft = leftSwipeAction(box);
	const restoreFrom = box.kind === "system" && (box.id === "archived" || box.id === "spam" || box.id === "trash") ? box.id : null;
	const restore = useCallback((row: Message) => { if (restoreFrom) void restoreRow(row, restoreFrom); }, [restoreFrom, restoreRow]);
	const [moving, setMoving] = useState<Message | null>(null);
	// Rows picked for a bulk action, by row id, and the last one picked (Shift-click ranges start there).
	const [picked, setPicked] = useState<Set<string>>(() => new Set());
	const [anchor, setAnchor] = useState<string | null>(null);
	const [movingPicked, setMovingPicked] = useState(false);
	const [bulkBusy, setBulkBusy] = useState(false);
	const [now, setNow] = useState(() => new Date());
	const scroller = useRef<HTMLDivElement>(null);
	const sentinel = useRef<HTMLDivElement>(null);

	const groups = useMemo(() => groupByDay(list.messages, now, getUserTimeZone()), [list.messages, now]);
	const unread = box.kind === "folder"
		? counts?.customFolders?.[box.id]?.unread ?? 0
		: box.id === "inbox" || box.id === "spam"
			? counts?.folders?.[view === "promotions" ? "promotions" : box.id]?.unread ?? 0
			: 0;
	const title = searching
		? t("desktop.search.results")
		: view === "promotions" ? t("mobile.inbox.other") : box.kind === "folder" ? box.name : isInbox ? t("mobile.inbox.title") : t(SYSTEM_BOX_LABEL[box.id]);
	const BoxIcon = box.kind === "folder" ? Folder : SYSTEM_BOX_ICON[box.id];

	const order = useMemo(() => list.messages.map((message) => message.id), [list.messages]);
	const pickedRows = list.messages.filter((message) => picked.has(message.id));
	const pickedIds = pickedRows.flatMap((message) => (message.threadMessageIds?.length ? message.threadMessageIds : [message.id]));
	const allPicked = order.length > 0 && pickedRows.length === order.length;
	const selecting = pickedRows.length > 0;

	// Rows are memoized: `pick` stays the same function and reads the latest order and anchor from here.
	const latest = useRef({ order, anchor });
	useEffect(() => { latest.current = { order, anchor }; });
	useListMotion(scroller, order);

	const pick = useCallback((message: Message, range: boolean) => {
		const { order, anchor } = latest.current;
		setPicked((current) => {
			const next = new Set(current);
			if (range) {
				for (const id of rangeBetween(order, anchor, message.id)) next.add(id);
			} else if (next.has(message.id)) next.delete(message.id);
			else next.add(message.id);
			return next;
		});
		setAnchor(message.id);
	}, []);

	function clearPicked() {
		setPicked(new Set());
		setAnchor(null);
	}

	async function markPicked(read: boolean) {
		if (!pickedIds.length) return;
		setBulkBusy(true);
		const ok = await postJson("/api/messages/bulk", { messageIds: pickedIds, action: read ? "read" : "unread" });
		setBulkBusy(false);
		if (!ok) return showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		clearPicked();
		refresh();
	}

	async function movePicked(target: MobileBox | "trash" | "archive") {
		if (!pickedIds.length) return;
		setBulkBusy(true);
		const ids = pickedIds;
		const ok = target === "trash" || target === "archive"
			? await move(ids, target)
			: target.kind === "folder"
				? await move(ids, "folder", { folder: { id: target.id, name: target.name } })
				: target.id === "archived" ? await move(ids, "archive")
					: target.id === "spam" || target.id === "trash" ? await move(ids, target.id)
						: await move(ids, "inbox", { undo: null });
		setBulkBusy(false);
		if (ok) clearPicked();
	}

	// Escape drops the picks.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			const target = event.target as HTMLElement | null;
			if (target?.closest("input, textarea, [contenteditable=true], [role=dialog]")) return;
			if (event.key === "Escape" && picked.size) {
				event.preventDefault();
				clearPicked();
			}
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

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

	return (
		<section aria-label={title} className="flex min-h-0 flex-col border-r border-line-subtle bg-canvas">
			<header className="shrink-0 px-4 pt-4 pb-2">
				<form
					role="search"
					onSubmit={(event) => { event.preventDefault(); setQuery(draft); }}
					className="relative"
				>
					<Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-fg-muted" />
					<Input
						type="search"
						value={draft}
						onChange={(event) => { setDraft(event.target.value); if (!event.target.value) setQuery(""); }}
						placeholder={t("desktop.search.placeholder")}
						aria-label={t("desktop.search.placeholder")}
						className="h-10 rounded-full bg-surface pr-9 pl-9"
					/>
					{draft && (
						<IconButton type="button" aria-label={t("desktop.search.clear")} onClick={() => { setDraft(""); setQuery(""); }} className="absolute top-1/2 right-1 h-8 w-8 -translate-y-1/2">
							<X className="h-4 w-4" />
						</IconButton>
					)}
				</form>
				<div className="mt-3 flex items-center gap-2">
					<div className="min-w-0 flex-1">
						<h1 className="mobile-display truncate text-xl font-semibold text-fg">{title}</h1>
						<p className="truncate text-xs text-fg-muted">
							{searching ? t("desktop.search.allMailboxes") : selectedMailbox ? getMailboxAddress(selectedMailbox) : ""}
							{!searching && unread > 0 && <> · <span className="font-semibold text-accent">{t("mobile.inbox.unreadCount", { count: unread })}</span></>}
						</p>
					</div>
					<IconButton aria-label={t("mobile.inbox.refresh")} onClick={() => { setNow(new Date()); void list.refetch(); }}>
						<RefreshCw className={cn("h-5 w-5", list.isRefetching && "animate-spin")} />
					</IconButton>
					<MailAssistantButton layout="desktop" />
				</div>
				{selecting ? (
					<div role="toolbar" aria-label={t("desktop.select.toolbar")} className="mobile-pop mt-2 flex items-center gap-0.5 rounded-2xl bg-accent-tint p-1 pl-3">
						<Checkbox
							checked={allPicked}
							aria-label={t(allPicked ? "desktop.select.none" : "desktop.select.all")}
							onChange={() => (allPicked ? clearPicked() : setPicked(new Set(order)))}
							className="h-5 w-5 cursor-pointer accent-primary"
						/>
						<span className="min-w-0 flex-1 truncate pl-1 text-sm font-semibold text-accent">{t("desktop.select.count", { count: pickedRows.length })}</span>
						<Tooltip label={t("desktop.select.read")}><IconButton className="h-8 w-8" aria-label={t("desktop.select.read")} disabled={bulkBusy} onClick={() => void markPicked(true)}><MailOpen className="h-5 w-5" /></IconButton></Tooltip>
						<Tooltip label={t("desktop.select.unread")}><IconButton className="h-8 w-8" aria-label={t("desktop.select.unread")} disabled={bulkBusy} onClick={() => void markPicked(false)}><Mail className="h-5 w-5" /></IconButton></Tooltip>
						<Tooltip label={t("mobile.thread.archive")}><IconButton className="h-8 w-8" aria-label={t("mobile.thread.archive")} disabled={bulkBusy} onClick={() => void movePicked("archive")}><Archive className="h-5 w-5" /></IconButton></Tooltip>
						<Tooltip label={t("mobile.folders.move")}><IconButton className="h-8 w-8" aria-label={t("mobile.folders.move")} disabled={bulkBusy} onClick={() => setMovingPicked(true)}><FolderInput className="h-5 w-5" /></IconButton></Tooltip>
						<Tooltip label={t("mobile.thread.trash")}><IconButton className="h-8 w-8" aria-label={t("mobile.thread.trash")} disabled={bulkBusy} onClick={() => void movePicked("trash")}><Trash2 className="h-5 w-5" /></IconButton></Tooltip>
						<Tooltip label={t("desktop.select.cancel")}><IconButton className="h-8 w-8" aria-label={t("desktop.select.cancel")} onClick={clearPicked}><X className="h-5 w-5" /></IconButton></Tooltip>
					</div>
				) : !searching && (
					<div className="mt-2 flex items-center gap-2">
						{promotionsOn && isInbox && (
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
					</div>
				)}
			</header>

			<div ref={scroller} className="min-h-0 flex-1 overflow-y-auto pb-6">
				{list.isLoading || list.mailboxesLoading ? (
					<div className="desktop-loading mx-2 mt-3 overflow-hidden rounded-2xl bg-surface shadow-sm" aria-busy="true"><SkeletonRows count={8} compact /></div>
				) : list.isError ? (
					<EmptyState className="py-12">
						<p>{t("mobile.loadError")}</p>
						<Button size="sm" className="mt-3" onClick={() => void list.refetch()}>{t("mobile.retry")}</Button>
					</EmptyState>
				) : list.messages.length === 0 ? (
					<EmptyState className="mobile-rise flex flex-col items-center gap-3 py-16">
						<span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-tint text-accent">
							{searching ? <Search className="h-8 w-8" /> : isInbox ? <Inbox className="h-8 w-8" /> : <BoxIcon className="h-8 w-8" />}
						</span>
						<p className="text-base font-medium text-fg">{t(searching ? "desktop.search.none" : unreadOnly ? "mobile.inbox.emptyUnread" : isInbox ? "mobile.inbox.empty" : "mobile.folders.empty")}</p>
					</EmptyState>
				) : (
					<div className="desktop-enter">{groups.map((group, groupIndex) => (
						<section key={`${group.group}-${groupIndex}`} aria-label={t(GROUP_LABEL[group.group])}>
							<h2 className="sticky top-0 z-10 bg-canvas px-4 pt-3 pb-1.5 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t(GROUP_LABEL[group.group])}</h2>
							<ul className="mx-2 divide-y divide-line-subtle overflow-hidden rounded-2xl bg-surface shadow-sm">
								{group.items.map((message) => (
									<MobileMessageRow
										key={message.id}
										message={message}
										undelivered={isUndelivered(message, failures)}
										now={now}
										onIntent={prefetch.conversation}
										onToggleStar={toggleStar}
										onOpen={onOpen}
										checked={picked.has(message.id)}
										selecting={selecting}
										onCheck={pick}
										selected={message.id === selectedId || !!message.threadMessageIds?.includes(selectedId ?? "")}
										onSwipeRight={setMoving}
										swipeLeft={swipeLeft}
										onSwipeLeft={swipeLeft === "archive" ? archiveRow : swipeLeft === "delete" ? deleteDraftRow : swipeLeft === "inbox" && restoreFrom ? restore : undefined}
									/>
								))}
							</ul>
						</section>
					))}</div>
				)}
				<div ref={sentinel} className="flex justify-center py-4">{isFetchingNextPage && <Spinner />}</div>
			</div>

			<MobileFolderSheet open={movingPicked} onOpenChange={setMovingPicked} mode="move" onPick={(target) => void movePicked(target)} />
			<MobileFolderSheet
				open={!!moving}
				onOpenChange={(open) => { if (!open) setMoving(null); }}
				mode="move"
				onPick={(target) => { if (moving) void moveRow(moving, target); }}
			/>
		</section>
	);
}

/** Right column when nothing is open. */
function ReadingPlaceholder() {
	const { t } = useLanguage();
	return (
		<div className="desktop-enter flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
			<span className="flex h-20 w-20 items-center justify-center rounded-3xl bg-accent-tint text-accent">
				<Mail className="h-10 w-10" />
			</span>
			<div>
				<p className="mobile-display text-lg font-semibold text-fg">{t("desktop.reading.emptyTitle")}</p>
				<p className="mt-1 text-sm text-fg-muted">{t("desktop.reading.emptyBody")}</p>
			</div>
		</div>
	);
}

/**
 * The desktop view: folders on the left, the conversations in the middle and
 * the open one on the right, in the same look as the phone view. The open
 * conversation is in the address (?id=), so a link or a notification opens it.
 */
export function DesktopMail() {
	const { t } = useLanguage();
	const { openComposer, openPreparedDraft, showNotice } = useCompose();
	const searchParams = useSearchParams();
	const selectedId = desktopMessageId(searchParams.toString());
	const [section, setSection] = useState<Section>("mail");
	const [box, setBoxState] = useState<MobileBox>(storedBox);

	function setBox(next: MobileBox) {
		setSection("mail");
		setBoxState(next);
		try {
			sessionStorage.setItem(BOX_KEY, JSON.stringify(next));
		} catch {
			// Private storage off: the choice lasts until the window closes.
		}
	}

	const open = useCallback((id: string | null) => setAddress(desktopHref(id, window.location.search)), []);
	const openMessage = useCallback((message: Message) => open(message.id), [open]);

	// The Windows app opens the composer (tray, mailto: links) through this instead of loading the page again.
	useEffect(() => {
		const host = window as unknown as { __maildesignOpen?: (href: string) => boolean };
		host.__maildesignOpen = (href) => {
			const url = new URL(href, window.location.origin);
			if (url.origin !== window.location.origin || url.pathname !== DESKTOP_PATH) return false;
			const id = desktopMessageId(window.location.search);
			if (id) url.searchParams.set("id", id);
			setAddress(`${url.pathname}${url.search}`);
			return true;
		};
		return () => { delete host.__maildesignOpen; };
	}, []);

	// The app's "Redactar" shortcut opens here with ?compose=1; the Windows app hands over mailto: links as ?mailto=.
	const wantsComposer = searchParams.get("compose") === "1";
	const mailto = searchParams.get("mailto");
	const { selectedMailbox, isLoading: mailboxesLoading } = useSelectedMailbox();
	useEffect(() => {
		if (!wantsComposer && !mailto) return;
		if (mailto && mailboxesLoading) return;
		const fields = parseMailto(mailto);
		if (fields && selectedMailbox && (fields.cc.length || fields.subject || fields.body)) {
			try {
				openPreparedDraft(prepareNewDraft({
					mailboxId: selectedMailbox.id,
					ownAddress: getMailboxAddress(selectedMailbox),
					to: fields.to,
					cc: fields.cc,
					subject: fields.subject,
					bodyText: fields.body,
				}));
			} catch {
				showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
			}
		} else {
			openComposer(fields?.to.length ? { to: fields.to } : undefined);
		}
		setAddress(desktopHref(selectedId));
	}, [wantsComposer, mailto, mailboxesLoading]); // eslint-disable-line react-hooks/exhaustive-deps

	// Escape closes the open conversation, unless a dialog or field has the key.
	useEffect(() => {
		function onKey(event: KeyboardEvent) {
			if (event.key !== "Escape" || !selectedId || event.defaultPrevented) return;
			const target = event.target as HTMLElement | null;
			if (target?.closest("input, textarea, [contenteditable=true], [role=dialog]")) return;
			open(null);
		}
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	return (
		<div className="desktop-view grid h-dvh grid-cols-[232px_minmax(300px,360px)_minmax(0,1fr)] overflow-hidden bg-canvas text-fg xl:grid-cols-[256px_420px_minmax(0,1fr)]">
			<Sidebar section={section} box={box} onSection={setSection} onBox={setBox} />
			{section === "calendar" ? (
				<main id="main-content" className="col-span-2 flex min-h-0 justify-center overflow-hidden bg-surface-subtle">
					<div className="flex min-h-0 w-full max-w-3xl flex-col">
						<MobileCalendar />
					</div>
				</main>
			) : (
				<>
					{/* Keyed by box: another box starts at the top, on its first tab, without a search. */}
					<MessageList key={`${box.kind}:${box.id}`} box={box} selectedId={selectedId} onOpen={openMessage} />
					<main id="main-content" className="flex min-h-0 flex-col bg-surface-subtle">
						{selectedId ? <MobileThread key={selectedId} messageId={selectedId} onClose={() => open(null)} /> : <ReadingPlaceholder />}
					</main>
				</>
			)}
		</div>
	);
}
