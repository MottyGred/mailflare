"use client";

import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { ContactAvatar } from "@/components/contacts/contact-avatar";
import { Archive, FolderInput, Inbox, Star, Trash2 } from "@/components/icons";
import { useCompose } from "@/components/compose/compose-context";
import { useLanguage } from "@/components/language-provider";
import { Checkbox, IconButton } from "@/design-system";
import { getEmailAddress, getEmailDisplayName } from "@/lib/email/address";
import { formatUserDate } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import type { Message } from "@/hooks/types";
import { cleanSnippet } from "./mobile-utils";

const SWIPE_COMMIT = 96;
/** How long the pointer rests on a row before its conversation starts loading. */
const PREFETCH_DWELL_MS = 70;

export function senderLabel(message: Pick<Message, "fromContactName" | "fromAddr">): string {
	return message.fromContactName?.trim() || getEmailDisplayName(message.fromAddr);
}

function rowTime(createdAt: string, now: Date): string {
	const date = new Date(createdAt);
	const sameDay = date.toDateString() === now.toDateString();
	return sameDay
		? formatUserDate(date, { hour: "numeric", minute: "2-digit" })
		: formatUserDate(date, { day: "numeric", month: "short" });
}

/**
 * One conversation in a list. Tapping opens it; the star toggles in place.
 * Swiping right past the line asks where to move it; swiping left archives
 * it, deletes a draft, or puts it back in the inbox (`swipeLeft` says which).
 * A draft opens in the composer instead of as a conversation.
 */
export const MobileMessageRow = memo(function MobileMessageRow({ message, now, index = 0, onToggleStar, onSwipeRight, onSwipeLeft, swipeLeft = "archive", onOpen, selected = false, checked = false, selecting = false, onCheck, undelivered = false, onIntent }: {
	message: Message;
	now: Date;
	index?: number;
	onToggleStar: (message: Message) => void;
	onSwipeRight?: (message: Message) => void;
	onSwipeLeft?: (message: Message) => void;
	swipeLeft?: "archive" | "inbox" | "delete" | null;
	/** Desktop view: opens the conversation beside the list instead of going to its page. */
	onOpen?: (message: Message) => void;
	/** Desktop view: this conversation is the one open beside the list. */
	selected?: boolean;
	/** Desktop view: picked for a bulk action. */
	checked?: boolean;
	/** Desktop view: some row is picked, so every row shows its checkbox. */
	selecting?: boolean;
	/** Desktop view: picks or drops the row; `range` when Shift was held (pick everything up to it). */
	onCheck?: (message: Message, range: boolean) => void;
	/** A recipient's server refused a message of this conversation. */
	undelivered?: boolean;
	/** Desktop view: the pointer rests on the row or presses it, so opening it is likely next. */
	onIntent?: (message: Message) => void;
}) {
	const { t } = useLanguage();
	const { openDraftComposer } = useCompose();
	const isDraft = message.status === "draft";
	const unread = message.threadUnread != null ? message.threadUnread > 0 : !message.read;
	const name = senderLabel(message);
	const [dx, setDx] = useState(0);
	const [leaving, setLeaving] = useState(false);
	const start = useRef<{ x: number; y: number; swiping: boolean } | null>(null);
	const moved = useRef(false);
	const dwell = useRef<number | null>(null);
	const desktop = !!onOpen;

	function stopDwell() {
		if (dwell.current) window.clearTimeout(dwell.current);
		dwell.current = null;
	}
	useEffect(() => stopDwell, []);

	function onPointerDown(event: React.PointerEvent) {
		if ((!onSwipeLeft && !onSwipeRight) || event.pointerType === "mouse") return;
		start.current = { x: event.clientX, y: event.clientY, swiping: false };
		moved.current = false;
	}
	function onPointerMove(event: React.PointerEvent) {
		const origin = start.current;
		if (!origin) return;
		const deltaX = event.clientX - origin.x;
		const deltaY = event.clientY - origin.y;
		if (!origin.swiping) {
			// Mostly vertical: the list scrolls. Mostly sideways: the row follows the finger.
			if (Math.abs(deltaY) > 10 && Math.abs(deltaY) >= Math.abs(deltaX)) { start.current = null; return; }
			if ((deltaX < -12 && onSwipeLeft) || (deltaX > 12 && onSwipeRight)) {
				origin.swiping = true;
				try {
					event.currentTarget.setPointerCapture(event.pointerId);
				} catch {
					// Capture is a nicety; the swipe still works without it.
				}
			} else return;
		}
		moved.current = true;
		setDx(Math.max(onSwipeLeft ? -320 : 0, Math.min(onSwipeRight ? 200 : 0, deltaX)));
	}
	function onPointerEnd() {
		const origin = start.current;
		start.current = null;
		if (!origin?.swiping) return;
		if (dx <= -SWIPE_COMMIT && onSwipeLeft) {
			setLeaving(true);
			window.setTimeout(() => onSwipeLeft(message), 180);
		} else {
			if (dx >= SWIPE_COMMIT && onSwipeRight) onSwipeRight(message);
			setDx(0);
		}
	}

	return (
		<li
			data-row={message.id}
			className={cn("relative overflow-hidden", desktop ? "desktop-row" : "mobile-rise", leaving && "transition-opacity duration-200 opacity-0")}
			style={desktop ? undefined : { animationDelay: `${Math.min(index, 12) * 25}ms` }}
			onPointerEnter={onIntent && ((event) => {
				if (event.pointerType !== "mouse") return;
				stopDwell();
				dwell.current = window.setTimeout(() => onIntent(message), PREFETCH_DWELL_MS);
			})}
			onPointerLeave={onIntent && stopDwell}
		>
			{onSwipeLeft && dx < 0 && (
				<div className={cn("absolute inset-0 flex items-center justify-end gap-2 px-6 text-sm font-semibold transition-colors", swipeLeft === "delete" ? (dx <= -SWIPE_COMMIT ? "bg-danger text-on-fill" : "bg-danger-tint text-danger") : dx <= -SWIPE_COMMIT ? "bg-primary text-on-fill" : "bg-accent-tint text-accent")} aria-hidden>
					{swipeLeft === "inbox" ? <Inbox className={cn("h-5 w-5 transition-transform", dx <= -SWIPE_COMMIT && "scale-125")} />
						: swipeLeft === "delete" ? <Trash2 className={cn("h-5 w-5 transition-transform", dx <= -SWIPE_COMMIT && "scale-125")} />
							: <Archive className={cn("h-5 w-5 transition-transform", dx <= -SWIPE_COMMIT && "scale-125")} />}
					{t(swipeLeft === "inbox" ? "mobile.swipe.inbox" : swipeLeft === "delete" ? "mobile.thread.trash" : "mobile.swipe.archive")}
				</div>
			)}
			{onSwipeRight && dx > 0 && (
				<div className={cn("absolute inset-0 flex items-center justify-start gap-2 px-6 text-sm font-semibold transition-colors", dx >= SWIPE_COMMIT ? "bg-success text-on-fill" : "bg-success-tint text-success")} aria-hidden>
					<FolderInput className={cn("h-5 w-5 transition-transform", dx >= SWIPE_COMMIT && "scale-125")} />
					{t("mobile.swipe.move")}
				</div>
			)}
			<div
				className={cn("relative flex touch-pan-y items-start gap-3 px-4 py-3 select-none", selected || checked ? "bg-accent-tint" : "bg-surface", desktop && !selected && !checked && "hover:bg-surface-subtle", desktop ? "transition-colors duration-200" : dx === 0 && "transition-transform duration-200")}
				style={dx ? { transform: `translateX(${leaving ? -400 : dx}px)` } : undefined}
				onPointerDown={(event) => {
					onPointerDown(event);
					onIntent?.(message);
				}}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerEnd}
				onPointerCancel={onPointerEnd}
			>
				{desktop && <span aria-hidden className={cn("absolute inset-y-3 left-0 w-1 origin-center rounded-full bg-primary transition-transform duration-200", selected ? "scale-y-100" : "scale-y-0")} />}
				{onCheck ? (
					<span className="group/check relative flex h-10 w-10 shrink-0 items-center justify-center">
						<ContactAvatar mailboxId={message.mailboxId} address={getEmailAddress(message.fromAddr)} name={name} hasManagedAvatar={message.fromContactHasAvatar} className={cn("h-10 w-10 transition-opacity", (checked || selecting) ? "opacity-0" : "group-hover/check:opacity-0")} />
						<Checkbox
							checked={checked}
							aria-label={t("desktop.select.row", { name })}
							onClick={(event) => { event.preventDefault(); onCheck(message, event.shiftKey); }}
							onChange={() => undefined}
							className={cn("absolute h-5 w-5 cursor-pointer accent-primary transition-opacity", (checked || selecting) ? "opacity-100" : "opacity-0 group-hover/check:opacity-100 focus-visible:opacity-100")}
						/>
					</span>
				) : (
					<ContactAvatar mailboxId={message.mailboxId} address={getEmailAddress(message.fromAddr)} name={name} hasManagedAvatar={message.fromContactHasAvatar} className="h-10 w-10" />
				)}
				<Link
					href={`/m/mail/${message.id}`}
					// The desktop view opens it beside the list, so the phone page is never needed there.
					prefetch={desktop ? false : undefined}
					className="min-w-0 flex-1 focus:outline-none"
					aria-current={selected ? "true" : undefined}
					onClick={(event) => {
						if (moved.current) return event.preventDefault();
						// Ctrl/Cmd-click picks the row, Shift-click picks a range, like a desktop mail app.
						if (onCheck && (event.metaKey || event.ctrlKey || event.shiftKey)) {
							event.preventDefault();
							onCheck(message, event.shiftKey);
							return;
						}
						// A draft has no conversation to read: it opens in the composer, where it can be sent or deleted.
						if (isDraft && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
							event.preventDefault();
							openDraftComposer(message.id);
							return;
						}
						if (onOpen && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
							event.preventDefault();
							onOpen(message);
						}
					}}
					draggable={false}
				>
					<div className="flex items-baseline gap-2">
						<span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "font-semibold text-fg" : "font-medium text-fg-secondary")}>
							{name}
							{(message.threadCount ?? 1) > 1 && <span className="ml-1 text-xs font-normal text-fg-muted">{message.threadCount}</span>}
						</span>
						<span className={cn("shrink-0 text-xs", unread ? "font-semibold text-accent" : "text-fg-muted")}>{rowTime(message.createdAt, now)}</span>
					</div>
					<div className="flex items-center gap-2">
						<span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "font-medium text-fg" : "text-fg-body")}>
							{message.subject?.trim() || t("mobile.thread.noSubject")}
						</span>
						{unread && <span className="h-2 w-2 shrink-0 rounded-full bg-primary" aria-hidden />}
					</div>
					<p className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{cleanSnippet(message.snippet)}</p>
					{(undelivered || !!message.labels?.length) && (
						<div className="mt-1.5 flex flex-wrap gap-1">
							{undelivered && <span className="rounded-full bg-danger-tint px-2 py-0.5 text-xs font-medium text-danger">{t("delivery.badge")}</span>}
							{message.labels?.slice(0, 3).map((label) => (
								<span key={label.id} className="rounded-full bg-accent-tint px-2 py-0.5 text-xs font-medium text-accent">{label.name}</span>
							))}
						</div>
					)}
				</Link>
				<IconButton
					aria-label={message.starred ? t("mobile.thread.unstar") : t("mobile.thread.star")}
					aria-pressed={message.starred}
					onClick={() => onToggleStar(message)}
					className="-mr-2 shrink-0"
				>
					<Star weight={message.starred ? "fill" : undefined} className={cn("h-5 w-5 transition-transform duration-200 active:scale-125", message.starred ? "text-accent" : "text-fg-subtle")} />
				</IconButton>
			</div>
		</li>
	);
});
