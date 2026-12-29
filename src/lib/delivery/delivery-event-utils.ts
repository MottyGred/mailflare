import { decodeWords } from "postal-mime";
import { getEmailAddress } from "@/lib/email/address";

/**
 * Why the receiving side did not take a message, for the text shown to the sender. `other` shows only
 * the server's own answer.
 */
export type DeliveryFailureReason = "blockedContent" | "unknownAddress" | "mailboxFull" | "blockedServer" | "suppressed" | "tooLarge" | "other";
export type DeliveryFailure = { recipient: string; reason: DeliveryFailureReason; detail: string | null };
export type DeliveryFailureEvent = DeliveryFailure & { messageId: string; sender: string; subject: string };

export const MAX_DELIVERY_DETAIL = 500;
const PREFIX = "cf.email.sending.message.";
/** The final outcomes that mean the recipient has not got the message. `deferred` is still being retried. */
const FAILED_TYPES = new Set(["bounced", "failed", "rejected"]);

type Json = Record<string, unknown>;
const object = (value: unknown): Json => (value && typeof value === "object" && !Array.isArray(value) ? value as Json : {});
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** An Email Sending event of a Cloudflare Queues event subscription, whichever its outcome. */
export function isSendingEvent(body: unknown): body is { type: string; payload: Json } {
	return text(object(body).type).startsWith(PREFIX);
}

/** Maps the receiving server's answer to a reason. Policy texts come first: a blocked attachment is a 552, like a full mailbox. */
export function classifyFailure(detail: string, type = ""): DeliveryFailureReason {
	const value = detail.toLowerCase();
	if (/potential security issue|blockedmessage|malware|virus|content.{0,20}(blocked|rejected)|attachment.{0,40}(blocked|not allowed)/.test(value)) return "blockedContent";
	if (/spamhaus|block ?list|blacklist|\brbl\b|client host .{0,80}blocked|poor reputation/.test(value)) return "blockedServer";
	if (/suppress/.test(value)) return "suppressed";
	if (/\b5\.1\.(1|10)\b|nosuchuser|user unknown|no such user|does not exist|mailbox unavailable|recipient not found/.test(value)) return "unknownAddress";
	if (/\b[45]\.2\.2\b|over ?quota|mailbox (is )?full|out of storage/.test(value)) return "mailboxFull";
	if (/\b5\.(3\.4|2\.3)\b|too large|size limit|exceeds .{0,30}size/.test(value)) return "tooLarge";
	return type === "rejected" && !value ? "suppressed" : "other";
}

/** The failure an event reports; null for a delivery, a retry in progress, a complaint or an event that names nobody. */
export function readFailureEvent(body: unknown): DeliveryFailureEvent | null {
	if (!isSendingEvent(body)) return null;
	const type = body.type.slice(PREFIX.length);
	if (!FAILED_TYPES.has(type)) return null;
	const payload = object(body.payload);
	const messageId = text(payload.messageId).replace(/^<|>$/g, "");
	const recipient = getEmailAddress(text(payload.recipient)).toLowerCase();
	if (!messageId || !recipient) return null;
	const detail = [object(payload.delivery).smtpResponse, object(payload.bounce).reason, object(payload.rejection).detail, object(payload.rejection).reason, object(payload.failure).reason]
		.map(text).find(Boolean) ?? "";
	const sender = getEmailAddress(text(payload.sender)).toLowerCase();
	return { messageId, sender, subject: decodeWords(text(payload.subject)), recipient, reason: classifyFailure(detail, type), detail: detail.slice(0, MAX_DELIVERY_DETAIL) || null };
}
