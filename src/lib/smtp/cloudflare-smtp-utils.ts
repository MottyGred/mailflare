/**
 * SMTP credentials for apps that send through Cloudflare Email Service (`smtp.mx.cloudflare.net:465`). The password is
 * a Cloudflare API token with Email Sending Edit, made in the account that owns the domain's zone, so it can send as
 * any onboarded domain of that account. Pure helpers; the service is `cloudflare-smtp.ts`.
 */

export const CLOUDFLARE_SMTP = {
	host: "smtp.mx.cloudflare.net",
	port: 465,
	security: "SSL/TLS (implicit TLS). STARTTLS on 587 and port 25 are not supported.",
	auth: "PLAIN or LOGIN",
	username: "api_token",
	maxMessageBytes: 25 * 1024 * 1024,
} as const;

/** `plugin_records` coordinates of a token made here: `core-smtp-tokens/token/<tokenId>`, index key = domain id. */
export const SMTP_RECORD_PLUGIN = "core-smtp-tokens";
export const SMTP_RECORD_COLLECTION = "token";

export type StoredSmtpToken = {
	tokenId: string;
	name: string;
	domainId: string;
	hostname: string;
	accountId: string;
	createdBy: string;
	createdAt: string;
	expiresOn: string | null;
};

export type PermissionGroup = { id: string; name: string; scopes?: string[] };

/** The account-level Email Sending write group, whatever Cloudflare calls it this year ("Write" in the API, "Edit" in the dashboard). */
export function pickEmailSendingPermissionGroup(groups: PermissionGroup[]): PermissionGroup | null {
	const candidates = groups.filter((group) => /^email sending (write|edit)$/i.test(group.name.trim()));
	return candidates.find((group) => !group.scopes || group.scopes.some((scope) => scope.includes("account"))) ?? candidates[0] ?? null;
}

const TOKEN_NAME = /^[\p{L}\p{N} @._:()/-]{1,120}$/u;

/** A checked token name, or the default `SMTP <address or domain>`. */
export function smtpTokenName(requested: unknown, hostname: string): string | null {
	if (requested === undefined || requested === null || requested === "") return `SMTP ${hostname}`;
	if (typeof requested !== "string") return null;
	const name = requested.trim();
	return TOKEN_NAME.test(name) ? name : null;
}

/** `expiresInDays` as an ISO date, null for no expiry, or undefined when the value is unusable. */
export function smtpTokenExpiry(days: unknown, now = new Date()): string | null | undefined {
	if (days === undefined || days === null || days === 0) return null;
	if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > 3650) return undefined;
	return new Date(now.getTime() + days * 86_400_000).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Body of `POST /accounts/{account_id}/tokens`: Email Sending Edit on that one account, nothing else. */
export function smtpTokenRequest(name: string, accountId: string, permissionGroupId: string, expiresOn: string | null) {
	return {
		name,
		policies: [{
			effect: "allow",
			permission_groups: [{ id: permissionGroupId }],
			resources: { [`com.cloudflare.api.account.${accountId}`]: "*" },
		}],
		...(expiresOn ? { expires_on: expiresOn } : {}),
	};
}

/** What the admin must give the token that MailDesign holds for this account, when it cannot make tokens. */
export const TOKEN_CREATOR_PERMISSION = "Account · Account API Tokens · Edit";

/** Steps to make the token by hand in the dashboard, for when MailDesign cannot. */
export function manualTokenSteps(accountId: string, hostname: string): string[] {
	return [
		`Open https://dash.cloudflare.com/${accountId}/api-tokens (Manage Account → Account API Tokens) in the Cloudflare account that owns ${hostname}.`,
		"Create Token → Create Custom Token.",
		"Permissions: Account · Email Sending · Edit. Nothing else.",
		"Create it and copy the value: it is the SMTP password, with username api_token.",
	];
}

/** The settings an app needs, without any secret. */
export function smtpSettings(hostname: string, accountId: string, addresses: string[]) {
	return {
		...CLOUDFLARE_SMTP,
		passwordIs: "A Cloudflare API token with Email Sending Edit made in the account that owns this domain",
		accountId,
		domain: hostname,
		fromAddresses: addresses,
		notes: [
			"Any address of an onboarded domain in that account can be used as From; use an address that exists in MailDesign so replies arrive.",
			"On the Workers Free plan Cloudflare only delivers to verified destination addresses (550 5.7.1 at RCPT TO). The account needs Workers Paid to send to anyone.",
			"Mail sent over SMTP does not appear in the MailDesign Sent folder.",
		],
	};
}
