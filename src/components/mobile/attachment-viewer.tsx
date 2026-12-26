"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowDownToLine, FileWarning } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Skeleton } from "@/design-system";
import type { ThreadMessage } from "@/hooks/types";
import { authFetch } from "@/lib/auth/client";
import type { AttachmentRisk } from "@/lib/email/attachment-risk";
import { attachmentPreview, attachmentUrl } from "./attachment-viewer-utils";

type Attachment = ThreadMessage["attachments"][number];

function TextPreview({ url }: { url: string }) {
	const { t } = useLanguage();
	const text = useQuery({
		queryKey: ["attachment-text", url],
		queryFn: async () => {
			const response = await authFetch(url);
			if (!response.ok) throw new Error(String(response.status));
			return response.text();
		},
	});
	if (text.isLoading) return <div className="h-full w-full space-y-3 p-5" aria-busy><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>;
	return <pre className="h-full w-full overflow-auto p-5 text-sm whitespace-pre-wrap text-fg-body">{text.isError ? t("attachment.loadFailed") : text.data}</pre>;
}

function ViewerBody({ file, messageId }: { file: Attachment; messageId: string }) {
	const { t } = useLanguage();
	const [acknowledged, setAcknowledged] = useState(false);
	const [started, setStarted] = useState(false);
	const [broken, setBroken] = useState(false);
	const risk = useQuery({
		queryKey: ["attachment-risk", messageId, file.id],
		queryFn: async (): Promise<AttachmentRisk> => {
			const response = await authFetch(attachmentUrl(messageId, file.id, "risk"));
			if (!response.ok) throw new Error(String(response.status));
			return response.json();
		},
	});
	const flagged = !!risk.data && risk.data.level !== "ok";
	const preview = broken ? "none" : attachmentPreview(file, navigator.pdfViewerEnabled !== false);
	const url = attachmentUrl(messageId, file.id, "preview");

	return (
		<>
			<DialogHeader className="mb-3 shrink-0 pr-10">
				<DialogTitle className="truncate">{file.filename}</DialogTitle>
				<DialogDescription>{Math.max(1, Math.round(file.size / 1024))} KB</DialogDescription>
			</DialogHeader>
			<div className="flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl bg-surface-muted">
				{preview === "pdf" && <iframe src={url} title={file.filename} className="h-full w-full border-0" />}
				{preview === "image" && <img src={url} alt={file.filename} onError={() => setBroken(true)} className="max-h-full max-w-full object-contain" />}
				{preview === "audio" && <audio src={url} controls onError={() => setBroken(true)} className="w-full max-w-lg px-4" />}
				{preview === "video" && <video src={url} controls onError={() => setBroken(true)} className="max-h-full max-w-full" />}
				{preview === "text" && <TextPreview url={url} />}
				{preview === "none" && (
					<div className="flex flex-col items-center gap-3 px-6 text-center">
						<FileWarning className="h-10 w-10 text-fg-muted" />
						<p className="text-sm text-fg-muted">{broken ? t("attachment.loadFailed") : t("attachment.unsupported")}</p>
					</div>
				)}
			</div>
			{risk.data && flagged && (
				<Alert tone={risk.data.level === "blocked" ? "danger" : "warning"} className="mt-3 shrink-0">
					<p className="font-medium">{risk.data.level === "blocked" ? t("attachment.risk.blocked") : t("attachment.risk.warning")}</p>
					<ul className="mt-1 list-disc pl-5">{risk.data.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
					<label className="mt-2 flex items-center gap-2">
						<Checkbox checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
						{t("attachment.risk.acknowledge")}
					</label>
				</Alert>
			)}
			<div className="mt-3 flex shrink-0 items-center justify-end gap-3">
				{started && <p role="status" className="min-w-0 flex-1 text-xs text-fg-muted">{t("attachment.downloadStarted")}</p>}
				{risk.isLoading || (flagged && !acknowledged) ? (
					<Button disabled><ArrowDownToLine className="h-4 w-4" />{t("attachment.download")}</Button>
				) : (
					<Button asChild>
						{/* No `download` attribute: the server names the file, and the phone app catches the plain navigation. */}
						<a href={attachmentUrl(messageId, file.id, flagged ? "acknowledged-download" : "download")} onClick={() => setStarted(true)}>
							<ArrowDownToLine className="h-4 w-4" />{t("attachment.download")}
						</a>
					</Button>
				)}
			</div>
		</>
	);
}

/** An attachment opened over the conversation: shown when the browser can, with its warnings and a download button. */
export function AttachmentViewer({ file, messageId, onClose }: { file: Attachment | null; messageId: string; onClose: () => void }) {
	return (
		<Dialog open={!!file} onOpenChange={(open) => { if (!open) onClose(); }}>
			{file && (
				<DialogContent className="flex h-full w-full max-w-5xl flex-col overflow-hidden p-4 sm:p-6">
					<ViewerBody key={file.id} file={file} messageId={messageId} />
				</DialogContent>
			)}
		</Dialog>
	);
}
