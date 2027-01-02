"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState, type ComponentType } from "react";
import { BrandArchived, BrandDrafts, BrandInbox, BrandSent, BrandSpam, BrandStarred, BrandTrash, Check, Folder, FolderPlus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getMailboxAddress } from "@/components/mailbox-selector-utils";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Spinner } from "@/design-system";
import { folderColorKeys } from "@/lib/folders/color-keys";
import { DEFAULT_FOLDER_COLOR, FOLDER_COLOR_VALUES } from "@/lib/folders/colors";
import type { FolderColor } from "@/lib/folders/types";
import { cn } from "@/lib/utils";
import { MOBILE_SYSTEM_BOXES, sameBox, type MobileBox, type MobileSystemBox } from "./mobile-utils";
import { createFolder, useMobileCounts, useMobileFolders, type MobileFolder } from "./use-mobile-data";

type IconType = ComponentType<{ className?: string; weight?: "fill"; style?: React.CSSProperties }>;

export const SYSTEM_BOX_ICON: Record<MobileSystemBox, IconType> = {
	inbox: BrandInbox,
	starred: BrandStarred,
	sent: BrandSent,
	drafts: BrandDrafts,
	archived: BrandArchived,
	spam: BrandSpam,
	trash: BrandTrash,
};

export const SYSTEM_BOX_LABEL = {
	inbox: "mobile.folders.inbox",
	starred: "mobile.folders.starred",
	sent: "mobile.folders.sent",
	drafts: "mobile.folders.drafts",
	archived: "mobile.folders.archived",
	spam: "mobile.folders.spam",
	trash: "mobile.folders.trash",
} as const;

/** Where a conversation can be moved to besides the user's folders. */
const MOVE_TARGETS: Array<"inbox" | "archived" | "spam" | "trash"> = ["inbox", "archived", "spam", "trash"];

export function folderBox(folder: MobileFolder): MobileBox {
	return { kind: "folder", id: folder.id, name: folder.name, color: folder.color };
}

export function FolderRow({ icon: Icon, iconColor, label, count, selected, onClick, dense = false, onContextMenu, onIntent }: {
	icon: IconType;
	iconColor?: string;
	label: string;
	count?: number;
	selected?: boolean;
	onClick: () => void;
	/** Desktop sidebar: shorter rows in body-size text. */
	dense?: boolean;
	/** Desktop sidebar: right-click opens the box's menu. */
	onContextMenu?: (event: React.MouseEvent) => void;
	/** Desktop sidebar: the pointer is on the box, so opening it is likely next. */
	onIntent?: () => void;
}) {
	return (
		<li onPointerEnter={onIntent && ((event) => { if (event.pointerType === "mouse") onIntent(); })}>
			<Button
				variant="ghost"
				aria-pressed={selected}
				onClick={onClick}
				onContextMenu={onContextMenu}
				className={cn("w-full justify-start gap-3 rounded-xl px-3 text-left font-normal", dense ? "h-10 text-sm" : "h-12 text-base", selected ? "bg-accent-tint text-accent hover:bg-accent-selected" : "text-fg hover:bg-surface-muted")}
			>
				<Icon className={cn("h-5 w-5 shrink-0", !iconColor && (selected ? "text-accent" : "text-fg-muted"))} weight={iconColor ? "fill" : undefined} style={iconColor ? { color: iconColor } : undefined} />
				<span className="min-w-0 flex-1 truncate">{label}</span>
				{!!count && <span className={cn("shrink-0 text-sm font-semibold", selected ? "text-accent" : "text-fg-muted")}>{count}</span>}
			</Button>
		</li>
	);
}

/** Name and colour for a new folder, inline in the sheet. */
export function NewFolderForm({ onCreated, onCancel }: { onCreated: (folder: MobileFolder) => void; onCancel: () => void }) {
	const { t } = useLanguage();
	const client = useQueryClient();
	const { selectedMailbox } = useSelectedMailbox();
	const [name, setName] = useState("");
	const [color, setColor] = useState<FolderColor>(DEFAULT_FOLDER_COLOR);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit(event: React.FormEvent) {
		event.preventDefault();
		const trimmed = name.trim();
		if (!trimmed || !selectedMailbox) return;
		setBusy(true);
		setError(null);
		const result = await createFolder(selectedMailbox.id, trimmed, color);
		setBusy(false);
		if (result === "exists") return setError(t("mobile.folders.exists"));
		if (result === "failed") return setError(t("mobile.thread.actionFailed"));
		await client.invalidateQueries({ queryKey: ["mobile-folders"] });
		onCreated(result);
	}

	return (
		<form onSubmit={submit} className="mobile-rise space-y-3 rounded-2xl border border-line-subtle bg-surface-muted p-3">
			<Input
				autoFocus
				value={name}
				maxLength={80}
				onChange={(event) => setName(event.target.value)}
				placeholder={t("mobile.folders.namePlaceholder")}
				aria-label={t("mobile.folders.name")}
				className="h-11 bg-surface text-base"
			/>
			<div role="radiogroup" aria-label={t("mobile.folders.color")} className="flex flex-wrap gap-2">
				{FOLDER_COLOR_VALUES.map((value) => (
					<Button
						key={value}
						type="button"
						variant="ghost"
						role="radio"
						aria-checked={color === value}
						aria-label={t(folderColorKeys[value])}
						onClick={() => setColor(value)}
						className={cn("flex h-8 w-8 items-center justify-center rounded-full p-0 ring-offset-2 ring-offset-surface-muted transition-transform", color === value && "scale-110 ring-2 ring-fg")}
						style={{ backgroundColor: value }}
					>
						{color === value && <Check className="h-4 w-4 text-on-fill" />}
					</Button>
				))}
			</div>
			{error && <p className="text-sm text-danger">{error}</p>}
			<div className="flex gap-2">
				<Button type="button" variant="ghost" onClick={onCancel} className="flex-1">{t("mobile.folders.cancel")}</Button>
				<Button type="submit" disabled={busy || !name.trim()} className="flex-1 gap-2">
					{busy && <Spinner className="h-4 w-4" />}
					{t("mobile.folders.create")}
				</Button>
			</div>
		</form>
	);
}

/**
 * One sheet for folders. To browse, it lists the built-in views and the
 * mailbox's folders and opens the one tapped. To move, it lists where a
 * conversation can go. Either way a new folder is one tap and a name away.
 */
export function MobileFolderSheet({ open, onOpenChange, mode, current, onPick }: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	mode: "browse" | "move";
	current?: MobileBox;
	onPick: (box: MobileBox) => void;
}) {
	const { t } = useLanguage();
	const { selectedMailbox } = useSelectedMailbox();
	const folders = useMobileFolders();
	const { data: counts } = useMobileCounts();
	const [creating, setCreating] = useState(false);

	function pick(box: MobileBox) {
		setCreating(false);
		onPick(box);
		onOpenChange(false);
	}

	const systemBoxes = mode === "browse" ? MOBILE_SYSTEM_BOXES : MOVE_TARGETS;
	const countFor = (id: MobileSystemBox) => {
		if (!counts?.folders) return 0;
		if (id === "inbox") return counts.folders.inbox?.unread ?? 0;
		if (id === "spam") return counts.folders.spam?.unread ?? 0;
		if (id === "drafts") return counts.folders.drafts?.total ?? 0;
		return 0;
	};

	return (
		<Dialog open={open} onOpenChange={(next) => { if (!next) setCreating(false); onOpenChange(next); }}>
			<DialogContent className="max-w-md gap-0 p-0">
				<DialogHeader className="px-5 pt-5 pb-1">
					<DialogTitle className="mobile-display text-xl">{t(mode === "browse" ? "mobile.folders.title" : "mobile.folders.moveTitle")}</DialogTitle>
					<DialogDescription className="truncate text-sm text-fg-muted">{selectedMailbox ? getMailboxAddress(selectedMailbox) : ""}</DialogDescription>
				</DialogHeader>

				<ul className="space-y-0.5 px-3 pt-2">
					{systemBoxes.map((id) => {
						const box: MobileBox = { kind: "system", id };
						return <FolderRow key={id} icon={SYSTEM_BOX_ICON[id]} label={t(SYSTEM_BOX_LABEL[id])} count={mode === "browse" ? countFor(id) : 0} selected={mode === "browse" && !!current && sameBox(current, box)} onClick={() => pick(box)} />;
					})}
				</ul>

				<section className="border-t border-line-subtle px-3 pt-3 pb-4 mt-3">
					<h3 className="px-2 pb-1 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.folders.mine")}</h3>
					{folders.isLoading ? (
						<div className="flex justify-center py-4"><Spinner /></div>
					) : (folders.data?.length ?? 0) === 0 && !creating ? (
						<p className="px-2 pb-2 text-sm text-fg-muted">{t("mobile.folders.none")}</p>
					) : (
						<ul className="space-y-0.5">
							{folders.data?.map((folder) => {
								const box = folderBox(folder);
								return (
									<FolderRow
										key={folder.id}
										icon={Folder}
										iconColor={folder.color}
										label={folder.name}
										count={mode === "browse" ? counts?.customFolders?.[folder.id]?.unread : 0}
										selected={mode === "browse" && !!current && sameBox(current, box)}
										onClick={() => pick(box)}
									/>
								);
							})}
						</ul>
					)}
					<div className="px-2 pt-2">
						{creating ? (
							<NewFolderForm onCreated={(folder) => (mode === "move" ? pick(folderBox(folder)) : setCreating(false))} onCancel={() => setCreating(false)} />
						) : (
							<Button variant="outline" onClick={() => setCreating(true)} disabled={!selectedMailbox} className="h-12 w-full gap-2 rounded-xl border-dashed border-accent text-accent hover:bg-accent-tint">
								<FolderPlus className="h-5 w-5" />
								{t(mode === "move" ? "mobile.folders.newAndMove" : "mobile.folders.new")}
							</Button>
						)}
					</div>
				</section>
			</DialogContent>
		</Dialog>
	);
}
