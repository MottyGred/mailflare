"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useAssistantAvailability } from "@/app/(dashboard)/use-assistant-availability";
import { IconButton, Tooltip } from "@/design-system";
import { cn } from "@/lib/utils";
import { AgentPanel } from "./agent-panel";
import { assistantLinkTarget, type MailAssistantLayout } from "./mail-assistant-utils";

/**
 * The AI assistant in the phone view (/m) and the desktop view (/escritorio): a button for the
 * header and, while open, the same chat the classic screens show in their side panel. On the
 * phone it covers the screen; on the desktop it sits over the reading pane on the right.
 */
export function MailAssistantButton({ layout, className }: { layout: MailAssistantLayout; className?: string }) {
	const { t } = useLanguage();
	const enabled = useAssistantAvailability();
	const [open, setOpen] = useState(false);
	const [fullSize, setFullSize] = useState(false);
	const [mounted, setMounted] = useState(false);
	const router = useRouter();
	const client = useQueryClient();

	// eslint-disable-next-line react-hooks/set-state-in-effect -- the portal target only exists in the browser.
	useEffect(() => setMounted(true), []);

	// An approved change (moved, archived, a new folder) shows in the lists right away.
	useEffect(() => {
		const refresh = () => {
			for (const key of ["mobile-messages", "mobile-counts", "mobile-folders", "mobile-thread"]) void client.invalidateQueries({ queryKey: [key] });
		};
		window.addEventListener("mailflare:messages-changed", refresh);
		window.addEventListener("mailflare:folders-changed", refresh);
		return () => {
			window.removeEventListener("mailflare:messages-changed", refresh);
			window.removeEventListener("mailflare:folders-changed", refresh);
		};
	}, [client]);

	if (!enabled) return null;

	// Email links in the chat open in this view instead of the classic screens.
	function onClickCapture(event: MouseEvent<HTMLDivElement>) {
		const anchor = (event.target as HTMLElement).closest("a");
		const href = anchor?.getAttribute("href");
		const target = href ? assistantLinkTarget(href, layout) : null;
		if (!target || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		event.stopPropagation();
		if (layout === "phone") setOpen(false);
		router.push(target);
	}

	const label = open ? t("agent.assistant.close") : t("agent.assistant.open");
	const wide = layout === "desktop" && fullSize;
	return (
		<>
			<Tooltip label={label}>
				<IconButton aria-label={label} aria-expanded={open} onClick={() => setOpen((value) => !value)} className={cn(open && "bg-accent-tint text-accent", className)}>
					<Sparkles className="h-5 w-5" />
				</IconButton>
			</Tooltip>
			{mounted && open && createPortal(
				<div
					onClickCapture={onClickCapture}
					className={cn(
						"mail-assistant fixed z-30 flex flex-col bg-surface text-fg",
						layout === "phone"
							? "inset-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
							: cn("top-2 right-2 bottom-2 rounded-2xl border border-line-subtle shadow-xl", wide ? "left-2" : "w-[min(420px,calc(100vw-1rem))]"),
					)}
				>
					<AgentPanel
						open
						fullSize={layout === "phone" || fullSize}
						onClose={() => { setOpen(false); setFullSize(false); }}
						onToggleFullSize={layout === "desktop" ? () => setFullSize((value) => !value) : undefined}
					/>
				</div>,
				document.body,
			)}
		</>
	);
}
