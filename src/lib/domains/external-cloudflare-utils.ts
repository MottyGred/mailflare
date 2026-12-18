/**
 * A domain whose zone lives in another Cloudflare account (a client's own account) keeps its own connection: that
 * account's id and an API token made there. Pure helpers; the service is `external-cloudflare.ts`.
 *
 * - Receiving: Cloudflare only hands mail to a Worker of the zone's own account, so the app uploads a small relay
 *   Worker there (`RELAY_WORKER_NAME`) and points the zone's catch-all at it. The relay posts each message, signed
 *   with `INBOUND_WEBHOOK_SECRET`, to this installation's `/api/inbound`.
 * - Sending: the platform binding refuses a domain of another account (`E_SENDER_DOMAIN_NOT_AVAILABLE`), so the
 *   domain's sending provider is `EXTERNAL_CLOUDFLARE_PROVIDER` and mail goes out through that account's Email
 *   Sending REST API.
 * - In this installation the domain is a manual zone (`zone_id = 'manual'`, receiving `none`), so no call is ever
 *   made with the installation's own `CF_TOKEN` for it.
 */

/** The sending provider id stored on `domains.sending_provider`. */
export const EXTERNAL_CLOUDFLARE_PROVIDER = "cloudflare-account";

/** The Worker uploaded to the other account. */
export const RELAY_WORKER_NAME = "mailflare-relay";

/** `plugin_records` coordinates of a connection: `core-external-cloudflare/domain/<domainId>`, index key = host name. */
export const EXTERNAL_RECORD_PLUGIN = "core-external-cloudflare";
export const EXTERNAL_RECORD_COLLECTION = "domain";

export const RELAY_COMPATIBILITY_DATE = "2026-05-20";

/** The permissions the token needs on the other account, in the words of Cloudflare's token editor. */
export const EXTERNAL_TOKEN_PERMISSIONS = [
	"Account · Workers Scripts · Edit",
	"Account · Email Sending · Edit",
	"Zone · Zone · Read",
	"Zone · DNS · Edit",
	"Zone · Zone Settings · Edit",
	"Zone · Email Routing Rules · Edit",
	"Zone · Email Sending · Edit",
] as const;

export type ExternalCloudflareInput = { hostname: string; accountId: string; token: string; replaceMx: boolean };

export type StoredExternalCloudflare = {
	accountId: string;
	zoneId: string;
	zoneName: string;
	/** The token, sealed with `MAILFLARE_ENCRYPTION_KEY` (`sealSendAsSecret`, context `externalTokenContext`). */
	token: string;
	relay: string;
	sendingSubdomainTag: string | null;
	/** Whether this connection turned Email Routing on, so removing the domain may turn it off again. */
	enabledEmailRouting: boolean;
	createdAt: string;
};

const ACCOUNT_ID = /^[0-9a-f]{32}$/;

/** A checked input, or the message to show. */
export function parseExternalCloudflareInput(body: unknown): { ok: true; value: Omit<ExternalCloudflareInput, "hostname"> & { hostname: string } } | { ok: false; error: string } {
	const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
	const hostname = typeof input.hostname === "string" ? input.hostname.trim().toLowerCase().replace(/\.+$/, "") : "";
	const accountId = typeof input.accountId === "string" ? input.accountId.trim().toLowerCase() : "";
	const token = typeof input.token === "string" ? input.token.trim().replace(/^Bearer\s+/i, "") : "";
	if (!/^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(hostname)) return { ok: false, error: "Enter a valid domain name such as example.com" };
	if (!ACCOUNT_ID.test(accountId)) return { ok: false, error: "The account ID is the 32-character code shown on the account's overview page in Cloudflare" };
	if (token.length < 20 || /\s/.test(token)) return { ok: false, error: "Paste the API token created in that Cloudflare account" };
	return { ok: true, value: { hostname, accountId, token, replaceMx: input.replaceMx === true } };
}

/** Binds a sealed token to one domain and account, so a copied value cannot be reused for another. */
export function externalTokenContext(domainId: string, accountId: string): string {
	return `external-cloudflare:${domainId}:${accountId}`;
}

/** The env the shared Cloudflare helpers run with for the other account: its token, and the relay as the email Worker. */
export function externalCloudflareEnv(env: CloudflareEnv, token: string): CloudflareEnv {
	return { ...env, CF_TOKEN: token, CF_API_KEY: undefined, CF_EMAIL: undefined, CF_EMAIL_WORKER_NAME: RELAY_WORKER_NAME } as CloudflareEnv;
}

/** Worker upload metadata for the relay: its two settings travel as secrets. */
export function relayUploadMetadata(appUrl: string, secret: string) {
	return {
		main_module: "relay.js",
		compatibility_date: RELAY_COMPATIBILITY_DATE,
		bindings: [
			{ type: "secret_text", name: "MAILFLARE_URL", text: appUrl.replace(/\/+$/, "") },
			{ type: "secret_text", name: "INBOUND_WEBHOOK_SECRET", text: secret },
		],
		observability: { enabled: true },
	};
}

/**
 * `Name <a@b>` as the REST API takes it: a plain address, or `{ address, name }`. The API only accepts printable ASCII
 * in a plain string, so a display name always travels in the object.
 */
export function sendingAddress(value: string): string | { address: string; name: string } {
	const match = /^\s*(.*?)\s*<([^<>\s]+@[^<>\s]+)>\s*$/.exec(value);
	if (!match) return value.trim();
	const name = match[1]!.replace(/^"(.*)"$/, "$1").replace(/\\(.)/g, "$1").trim();
	return name ? { address: match[2]!, name } : match[2]!;
}

/** The body of a Cloudflare Email Sending REST request (`/accounts/<id>/email/sending/send`). */
export function emailSendingBody(message: {
	from: string;
	to: string[];
	cc?: string[];
	bcc?: string[];
	subject: string;
	html?: string;
	text?: string;
	headers?: Record<string, string>;
	attachments?: { filename: string; type: string; content: string; disposition: "attachment" | "inline"; contentId?: string | null }[];
}) {
	const headers = Object.fromEntries(Object.entries(message.headers ?? {}).filter(([name]) => !/^(message-id|reply-to)$/i.test(name)));
	const replyTo = Object.entries(message.headers ?? {}).find(([name]) => name.toLowerCase() === "reply-to")?.[1];
	return {
		from: sendingAddress(message.from),
		to: message.to.map(sendingAddress),
		...(message.cc?.length ? { cc: message.cc.map(sendingAddress) } : {}),
		...(message.bcc?.length ? { bcc: message.bcc.map(sendingAddress) } : {}),
		...(replyTo ? { reply_to: sendingAddress(replyTo) } : {}),
		subject: message.subject,
		...(message.text !== undefined ? { text: message.text } : {}),
		...(message.html !== undefined ? { html: message.html } : {}),
		...(Object.keys(headers).length ? { headers } : {}),
		...(message.attachments?.length
			? {
				attachments: message.attachments.map((attachment) => ({
					filename: attachment.filename,
					type: attachment.type,
					content: attachment.content,
					disposition: attachment.disposition,
					...(attachment.contentId ? { content_id: attachment.contentId } : {}),
				})),
			}
			: {}),
	};
}

/** Cloudflare's own Message-ID for a REST send, in angle brackets as replies carry it. */
export function sentMessageId(result: unknown): string | null {
	const id = (result as { result?: { message_id?: unknown } } | null)?.result?.message_id;
	if (typeof id !== "string" || !id.trim()) return null;
	const trimmed = id.trim();
	return trimmed.startsWith("<") ? trimmed : `<${trimmed}>`;
}
