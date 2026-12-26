/** Pure helpers of the attachment viewer. No React, no fetch: tested in tests/attachment-viewer.test.mjs. */
import { getInlineContentType, getMimeEssence } from "@/lib/http/content-type";

export type AttachmentPreview = "pdf" | "image" | "audio" | "video" | "text" | "none";

/** Longer text files are offered as a download instead of being put on the page whole. */
const MAX_TEXT_BYTES = 1024 * 1024;

export function attachmentUrl(messageId: string, attachmentId: string, mode: "preview" | "risk" | "download" | "acknowledged-download"): string {
	const query = { preview: "preview=1", risk: "risk=1", download: "download=1", "acknowledged-download": "download=1&acknowledge=1" }[mode];
	return `/api/messages/${messageId}/attachments/${attachmentId}?${query}`;
}

/**
 * How an attachment can be shown inside the app. Follows the server's own list of types it serves inline: anything
 * else would answer a preview with a download. `pdfViewer` is false where the browser cannot show a PDF in a page
 * (Android's WebView).
 */
export function attachmentPreview(file: { type: string; size: number }, pdfViewer: boolean): AttachmentPreview {
	const type = getInlineContentType(file.type) ? getMimeEssence(file.type) : null;
	if (!type) return "none";
	if (type === "application/pdf") return pdfViewer ? "pdf" : "none";
	if (type.startsWith("image/")) return "image";
	if (type.startsWith("audio/")) return "audio";
	if (type.startsWith("video/")) return "video";
	return file.size <= MAX_TEXT_BYTES ? "text" : "none";
}
