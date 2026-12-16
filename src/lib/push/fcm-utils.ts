import { formatSenderLabel } from "@/lib/email/sender-label";
import type { NewMessageNotification } from "@/lib/realtime/types";

/** The fields of a Firebase service account JSON file that FCM HTTP v1 needs. */
export type FcmServiceAccount = { projectId: string; clientEmail: string; privateKey: string };

/** Reads `FCM_SERVICE_ACCOUNT` (the downloaded JSON file, as is); null when missing or incomplete. */
export function parseFcmServiceAccount(value: string | undefined | null): FcmServiceAccount | null {
	if (!value?.trim()) return null;
	try {
		const json = JSON.parse(value) as { project_id?: unknown; client_email?: unknown; private_key?: unknown };
		if (typeof json.project_id !== "string" || typeof json.client_email !== "string" || typeof json.private_key !== "string") return null;
		if (!json.private_key.includes("PRIVATE KEY")) return null;
		return { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
	} catch {
		return null;
	}
}

/** An FCM registration token: long, URL-safe, with a colon after the instance id. */
export function isFcmToken(token: string): boolean {
	return /^[A-Za-z0-9_:\-]{100,4096}$/.test(token);
}

/**
 * The FCM v1 message for a new email. With previews on, the sender is the
 * title and the subject the body (like Gmail); off, only "Correo nuevo".
 * `data.url` is the in-app address a tap opens.
 */
export function buildFcmMessage(token: string, device: { previews: boolean }, message: NewMessageNotification) {
	const sender = formatSenderLabel(message.from, message.fromName).slice(0, 120);
	const title = device.previews ? sender || "Correo nuevo" : "ADesign Mail";
	const body = device.previews ? (message.subject?.trim() || "(Sin asunto)").slice(0, 180) : "Correo nuevo";
	return {
		message: {
			token,
			notification: { title, body },
			data: { url: `/inbox/${message.messageId}`, messageId: message.messageId, mailboxId: message.mailboxId },
			android: {
				priority: "high",
				collapse_key: message.mailboxId.slice(0, 64),
				notification: { channel_id: "mail", tag: message.messageId.slice(0, 64), icon: "ic_stat_notify", color: "#c4069f", sound: "default" },
			},
		},
	};
}

/** Whether an FCM error means the token is gone for good and the registration should be deleted. */
export function isStaleFcmError(status: number, body: unknown): boolean {
	if (status === 404) return true;
	const error = (body as { error?: { details?: Array<{ errorCode?: string }> } } | null)?.error;
	return Boolean(error?.details?.some((detail) => detail.errorCode === "UNREGISTERED"));
}
