"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ContactAvatar } from "@/components/contacts/contact-avatar";
import { useCompose } from "@/components/compose/compose-context";
import { Archive, ArrowLeft, FolderInput, X, Forward, Paperclip, Reply, ReplyAll, Star, Trash2 } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getMailboxAddress } from "@/components/mailbox-selector-utils";
import { getReplyRecipients, getReplyThreading, hasAdditionalRecipients, prepareForwardDraft, prepareReplyDraft } from "@/components/message-actions/utils";
import { EmailHtmlRenderer } from "@/components/messages/email-html-renderer";
import { allowRemoteContentFromSender, loadRemoteContentPolicy, REMOTE_CONTENT_CHANGE_EVENT, shouldAutoLoadRemote, type RemoteContentPolicy } from "@/components/messages/use-remote-content-utils";
import { Alert, Button, EmptyState, IconButton, Skeleton } from "@/design-system";
import { getEmailAddress, getEmailDisplayName, splitEmailAddressList } from "@/lib/email/address";
import { resolveEmailCidUrls } from "@/lib/email/html";
import type { DeliveryFailure } from "@/lib/delivery/delivery-event-utils";
import { formatUserDate } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import type { Message, ThreadMessage } from "@/hooks/types";
import { AttachmentViewer } from "./attachment-viewer";
import { MobileFolderSheet } from "./mobile-folder-sheet";
import { senderLabel } from "./mobile-message-row";
import type { MobileBox } from "./mobile-utils";
import { useDeliveryFailures } from "./use-delivery-failures";
import { useMobileActions } from "./use-mobile-actions";
import { postJson, useListedMessage, useMobileBody, useMobileThread, useRefreshMail } from "./use-mobile-data";

type Body = { textBody: string | null; htmlBody: string | null };

function hasBody(message: ThreadMessage): boolean {
	return !message.bodyDeferred && (message.htmlBody != null || message.textBody != null);
}

/** The text or HTML of a message, loading it first when the thread left it out. */
function useMessageBody(message: ThreadMessage, open: boolean): { body: Body | null; loading: boolean; failed: boolean } {
	const inline = hasBody(message);
	const fetched = useMobileBody(message.id, open && !inline);
	if (inline) return { body: { textBody: message.textBody, htmlBody: message.htmlBody }, loading: false, failed: false };
	return { body: fetched.data ?? null, loading: fetched.isLoading, failed: fetched.isError };
}

/** The account's remote content setting for this sender; null until it has loaded. */
function useRemotePolicy(sender: string, enabled: boolean): RemoteContentPolicy | null {
	const [policy, setPolicy] = useState<RemoteContentPolicy | null>(null);
	useEffect(() => {
		if (!enabled) return;
		let live = true;
		const load = () => loadRemoteContentPolicy(sender).then((next) => { if (live) setPolicy(next); }, () => {});
		load();
		window.addEventListener(REMOTE_CONTENT_CHANGE_EVENT, load);
		return () => {
			live = false;
			window.removeEventListener(REMOTE_CONTENT_CHANGE_EVENT, load);
		};
	}, [sender, enabled]);
	return policy;
}

/**
 * What stands in for a conversation while it loads, in the place and size of the real one: the
 * subject and sender the list already knows, and grey lines for the text.
 */
function ThreadPlaceholder({ message }: { message: Message | null }) {
	const { t } = useLanguage();
	return (
		<div aria-busy="true">
			<div className="px-1 pt-1 pb-3">
				{message
					? <h1 className="mobile-display text-2xl leading-tight font-semibold text-fg">{message.subject?.trim() || t("mobile.thread.noSubject")}</h1>
					: <Skeleton className="h-7 w-2/3" />}
			</div>
			<div className="overflow-hidden rounded-2xl bg-surface shadow-md">
				<div className="flex items-start gap-3 px-4 py-3">
					{message
						? <ContactAvatar mailboxId={message.mailboxId} address={getEmailAddress(message.fromAddr)} name={senderLabel(message)} hasManagedAvatar={message.fromContactHasAvatar} className="h-10 w-10" />
						: <Skeleton className="h-10 w-10 rounded-full" />}
					<div className="min-w-0 flex-1">
						{message ? <span className="block truncate text-sm font-medium text-fg">{senderLabel(message)}</span> : <Skeleton className="h-4 w-40" />}
						<Skeleton className="mt-1.5 h-3 w-24" />
					</div>
				</div>
				<div className="space-y-2 border-t border-line-subtle px-4 pt-4 pb-6"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-4 w-2/3" /></div>
			</div>
		</div>
	);
}

function MessageCard({ message, failures, open, onToggle, ownAddresses, index }: {
	message: ThreadMessage;
	/** Recipients whose server refused it. */
	failures?: DeliveryFailure[];
	open: boolean;
	onToggle: () => void;
	ownAddresses: Set<string>;
	index: number;
}) {
	const { t } = useLanguage();
	const { body, loading, failed } = useMessageBody(message, open);
	const [viewing, setViewing] = useState<ThreadMessage["attachments"][number] | null>(null);
	const name = senderLabel(message);
	const recipients = splitEmailAddressList(message.toAddr)
		.map((entry) => ownAddresses.has(getEmailAddress(entry).toLowerCase()) ? t("mobile.thread.me") : getEmailDisplayName(entry));
	const files = message.attachments.filter((attachment) => attachment.disposition === "attachment" || !attachment.contentId);
	const htmlBody = body?.htmlBody ?? null;
	const sender = getEmailAddress(message.fromAddr).toLowerCase();
	const remotePolicy = useRemotePolicy(sender, open && !!htmlBody);
	const autoAllowRemote = shouldAutoLoadRemote(remotePolicy, message.status === "spam");
	const html = useMemo(() => {
		if (!htmlBody) return null;
		const urls = new Map<string, string>();
		for (const attachment of message.attachments) {
			if (attachment.contentId) urls.set(attachment.contentId.replace(/^<|>$/g, ""), `/api/messages/${message.id}/attachments/${attachment.id}?preview=1`);
		}
		return urls.size ? resolveEmailCidUrls(htmlBody, urls) : htmlBody;
	}, [htmlBody, message.attachments, message.id]);

	return (
		<article className={cn("mobile-rise overflow-hidden rounded-2xl bg-surface shadow-sm transition-shadow duration-200", open && "shadow-md")} style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}>
			<Button variant="ghost" onClick={onToggle} aria-expanded={open} className="h-auto w-full items-start justify-start gap-3 rounded-none px-4 py-3 text-left font-normal whitespace-normal hover:bg-surface-muted">
				<ContactAvatar mailboxId={message.mailboxId} address={getEmailAddress(message.fromAddr)} name={name} hasManagedAvatar={message.fromContactHasAvatar} className="h-10 w-10" />
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2">
						<span className={cn("min-w-0 flex-1 truncate text-sm", message.read ? "font-medium text-fg" : "font-semibold text-fg")}>{name}</span>
						<span className="shrink-0 text-xs text-fg-muted">{formatUserDate(message.createdAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span>
					</span>
					<span className="block truncate text-xs text-fg-muted">
						{open ? t("mobile.thread.to", { names: recipients.join(", ") }) : message.snippet}
					</span>
					{!!failures?.length && <span className="mt-1 inline-block rounded-full bg-danger-tint px-2 py-0.5 text-xs font-medium text-danger">{t("delivery.badge")}</span>}
				</span>
				{files.length > 0 && !open && <Paperclip className="mt-1 h-4 w-4 shrink-0 text-fg-muted" />}
			</Button>
			{open && (
				<div className="mobile-rise border-t border-line-subtle px-4 pt-3 pb-4">
					{!!failures?.length && (
						<Alert tone="danger" className="mb-3 space-y-2">
							{failures.map((failure) => (
								<div key={failure.recipient}>
									<p className="font-semibold break-words">{t("delivery.notDeliveredTo", { recipient: failure.recipient })}</p>
									<p>{t(`delivery.reason.${failure.reason}`)}</p>
									{failure.detail && <p className="mt-1 text-xs break-words">{t("delivery.serverSaid", { detail: failure.detail })}</p>}
								</div>
							))}
						</Alert>
					)}
					{loading ? (
						<div className="space-y-2" aria-busy><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-4 w-2/3" /></div>
					) : failed ? (
						<p className="text-sm text-fg-muted">{t("mobile.loadError")}</p>
					) : html ? (
						<EmailHtmlRenderer html={html} autoAllowRemote={autoAllowRemote}
							onAllowRemote={remotePolicy?.mode === "new_sender" && sender ? () => void allowRemoteContentFromSender(sender).catch(() => {}) : undefined} />
					) : (
						<p className="text-sm whitespace-pre-wrap text-fg-body">{body?.textBody ?? message.snippet}</p>
					)}
					{files.length > 0 && (
						<ul className="mt-4 grid grid-cols-2 gap-2">
							{files.map((file) => (
								<li key={file.id}>
									<Button variant="ghost" onClick={() => setViewing(file)} className="h-auto w-full justify-start gap-2 rounded-xl border border-line bg-surface-subtle px-3 py-2 text-left text-xs font-normal text-fg-body hover:bg-surface-muted active:bg-surface-muted">
										<Paperclip className="h-4 w-4 shrink-0 text-accent" />
										<span className="min-w-0">
											<span className="block truncate font-medium">{file.filename}</span>
											<span className="block text-fg-muted">{Math.max(1, Math.round(file.size / 1024))} KB</span>
										</span>
									</Button>
								</li>
							))}
						</ul>
					)}
					<AttachmentViewer file={viewing} messageId={message.id} onClose={() => setViewing(null)} />
				</div>
			)}
		</article>
	);
}

/** A conversation as cards, newest open, with archive, delete, star and a reply bar. */
export function MobileThread({ messageId, onClose }: {
	messageId: string;
	/** Desktop view: the conversation sits beside the list, and closing it (or moving it away) calls this instead of going back. */
	onClose?: () => void;
}) {
	const { t } = useLanguage();
	const router = useRouter();
	const client = useQueryClient();
	const refresh = useRefreshMail();
	const { mailboxes } = useSelectedMailbox();
	const { openPreparedDraft, openDraftComposer, showNotice } = useCompose();
	const { move, markOpened } = useMobileActions();
	const listed = useListedMessage(messageId);
	const thread = useMobileThread(messageId);
	const items = useMemo(() => (thread.data?.messages ?? []).filter((message) => message.status !== "draft"), [thread.data]);
	const failures = useDeliveryFailures(items);
	const latest = items[items.length - 1];
	const [openIds, setOpenIds] = useState<Set<string> | null>(null);
	const opened = openIds ?? new Set(items.filter((message, index) => index === items.length - 1 || !message.read).map((message) => message.id));
	const latestBody = useMessageBody(latest ?? ({ id: messageId, attachments: [] } as unknown as ThreadMessage), !!latest);
	const [starred, setStarred] = useState<boolean | null>(null);
	const isStarred = starred ?? items.some((message) => message.starred);
	const [busy, setBusy] = useState(false);
	const [moving, setMoving] = useState(false);

	const mailbox = mailboxes.find((entry) => entry.id === latest?.mailboxId) ?? null;
	const ownAddress = mailbox ? getMailboxAddress(mailbox) : "";
	const ownList = useMemo(() => [ownAddress, ...(mailbox?.senderAddresses ?? [])].filter(Boolean), [ownAddress, mailbox?.senderAddresses]);
	const ownSet = useMemo(() => new Set(ownList.map((address) => address.toLowerCase())), [ownList]);

	// Opening marks the conversation read, and the badge follows.
	const unreadIds = items.filter((message) => !message.read).map((message) => message.id).join(",");
	useEffect(() => {
		if (!unreadIds) return;
		void markOpened(unreadIds.split(","));
	}, [unreadIds, markOpened]);

	// A draft opened by its address has no conversation to show: hand it to the composer instead
	// of leaving an empty page whose Delete button can never be pressed.
	const draftOnly = !!thread.data && items.length === 0 && (thread.data.messages ?? []).some((message) => message.id === messageId && message.status === "draft");
	useEffect(() => {
		if (!draftOnly) return;
		openDraftComposer(messageId);
		back();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [draftOnly, messageId]);

	function back() {
		if (onClose) return onClose();
		if (window.history.length > 1) router.back();
		else router.replace("/m");
	}

	/** Leaves right away: the row goes with it, and a refusal brings it back with a notice. */
	function act(action: "archive" | "trash") {
		if (!items.length) return;
		void move(items.map((message) => message.id), action, { rowId: messageId });
		back();
	}

	/** Files the conversation where the move sheet says, then goes back to the list. */
	async function moveTo(box: MobileBox) {
		const ids = items.map((message) => message.id);
		if (!ids.length) return;
		setBusy(true);
		const ok = box.kind === "folder"
			? await move(ids, "folder", { folder: { id: box.id, name: box.name } })
			: box.id === "archived" ? await move(ids, "archive")
				: box.id === "spam" || box.id === "trash" ? await move(ids, box.id)
					: await move(ids, "inbox", { undo: null });
		setBusy(false);
		if (ok) back();
	}

	async function toggleStar() {
		if (!latest) return;
		const next = !isStarred;
		setStarred(next);
		const targets = next ? [latest] : items.filter((message) => message.starred || message.id === latest.id);
		const results = await Promise.all(targets.map((message) => postJson(`/api/messages/${encodeURIComponent(message.id)}/star`)));
		if (results.some((ok) => !ok)) {
			setStarred(!next);
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		}
		void client.invalidateQueries({ queryKey: ["mobile-thread", messageId] });
		refresh();
	}

	function reply(mode: "reply" | "replyAll") {
		if (!latest) return;
		try {
			const prepared = prepareReplyDraft({
				mailboxId: latest.mailboxId,
				senderAddress: latest.fromAddr,
				ownAddress,
				subject: latest.subject,
				bodyText: latestBody.body?.textBody ?? latest.snippet ?? "",
				bodyHtml: latestBody.body?.htmlBody ?? null,
				sentAt: latest.createdAt,
				recipients: getReplyRecipients(latest, ownList, mode),
				threading: getReplyThreading(latest),
			});
			openPreparedDraft(prepared);
		} catch {
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		}
	}

	function forward() {
		if (!latest) return;
		try {
			openPreparedDraft(prepareForwardDraft({
				mailboxId: latest.mailboxId,
				ownAddress,
				message: latest,
				bodyText: latestBody.body?.textBody ?? latest.snippet ?? "",
				bodyHtml: latestBody.body?.htmlBody ?? null,
			}));
		} catch {
			showNotice(t("mobile.thread.actionFailed"), { tone: "error" });
		}
	}

	const canReplyAll = !!latest && hasAdditionalRecipients(latest, ownList);
	const subject = latest?.subject?.trim() || t("mobile.thread.noSubject");

	return (
		<div className="mobile-slide-in flex min-h-0 flex-1 flex-col">
			<header className="flex shrink-0 items-center gap-1 bg-canvas px-2 py-2">
				{onClose
					? <IconButton aria-label={t("desktop.thread.close")} onClick={back}><X className="h-5 w-5" /></IconButton>
					: <IconButton aria-label={t("mobile.thread.back")} onClick={back}><ArrowLeft className="h-5 w-5" /></IconButton>}
				<div className="flex-1" />
				<IconButton aria-label={t("mobile.folders.move")} onClick={() => setMoving(true)} disabled={busy || !latest}><FolderInput className="h-5 w-5" /></IconButton>
				<IconButton aria-label={t("mobile.thread.archive")} onClick={() => act("archive")} disabled={busy || !latest}><Archive className="h-5 w-5" /></IconButton>
				<IconButton aria-label={t("mobile.thread.trash")} onClick={() => act("trash")} disabled={busy || !latest}><Trash2 className="h-5 w-5" /></IconButton>
				<IconButton aria-label={isStarred ? t("mobile.thread.unstar") : t("mobile.thread.star")} aria-pressed={isStarred} onClick={() => void toggleStar()} disabled={!latest}>
					<Star weight={isStarred ? "fill" : undefined} className={cn("h-5 w-5 transition-transform duration-200 active:scale-125", isStarred && "text-accent")} />
				</IconButton>
			</header>

			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-6">
				{thread.isLoading ? (
					<ThreadPlaceholder message={listed} />
				) : !latest ? (
					<EmptyState className="py-12">
						<p>{t(thread.isError && thread.error?.message !== "404" ? "mobile.loadError" : "mobile.thread.notFound")}</p>
						<Button size="sm" className="mt-3" onClick={() => (onClose ? onClose() : router.replace("/m"))}>{t("mobile.thread.back")}</Button>
					</EmptyState>
				) : (
					<>
						<div className="px-1 pt-1 pb-3">
							<h1 className="mobile-display text-2xl leading-tight font-semibold text-fg">{subject}</h1>
							<div className="mt-2 flex flex-wrap items-center gap-1.5">
								{items.length > 1 && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs font-medium text-fg-secondary">{t("mobile.thread.messages", { count: items.length })}</span>}
								{(latest.labels ?? []).map((label) => (
									<span key={label.id} className="rounded-full bg-accent-tint px-2 py-0.5 text-xs font-medium text-accent">{label.name}</span>
								))}
							</div>
						</div>
						<div className="space-y-2">
							{items.map((message, index) => (
								<MessageCard
									key={message.id}
									message={message}
									failures={failures[message.id]}
									index={index}
									ownAddresses={ownSet}
									open={opened.has(message.id)}
									onToggle={() => setOpenIds(() => {
										const next = new Set(opened);
										if (next.has(message.id)) next.delete(message.id);
										else next.add(message.id);
										return next;
									})}
								/>
							))}
						</div>
					</>
				)}
			</div>

			{latest && (
				<footer className="flex shrink-0 items-center gap-2 border-t border-line-subtle bg-surface px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
					<Button variant="outline" onClick={() => reply("reply")} className="h-11 flex-1 rounded-full">
						<Reply className="h-4 w-4" />{t("mobile.thread.reply")}
					</Button>
					{canReplyAll && (
						<Button variant="outline" onClick={() => reply("replyAll")} className="h-11 flex-1 rounded-full">
							<ReplyAll className="h-4 w-4" />{t("mobile.thread.replyAll")}
						</Button>
					)}
					<IconButton aria-label={t("mobile.thread.forward")} onClick={forward} className="flex h-11 w-11 items-center justify-center bg-primary text-on-fill hover:bg-primary-hover">
						<Forward className="h-5 w-5" />
					</IconButton>
				</footer>
			)}
			<MobileFolderSheet open={moving} onOpenChange={setMoving} mode="move" onPick={(box) => void moveTo(box)} />
		</div>
	);
}
