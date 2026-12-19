import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { domains, mailboxAliases, mailboxes, pluginRecords } from "@/db/schema";
import { cfRequest } from "@/lib/cloudflare-api";
import { CloudflareApiError } from "@/lib/cloudflare-api-error";
import { externalSendingConfig } from "@/lib/domains/external-cloudflare";
import { externalCloudflareEnv } from "@/lib/domains/external-cloudflare-utils";
import { createAuditLog } from "@/lib/mailboxes/audit";
import {
	manualTokenSteps,
	type PermissionGroup,
	pickEmailSendingPermissionGroup,
	SMTP_RECORD_COLLECTION,
	SMTP_RECORD_PLUGIN,
	smtpSettings,
	smtpTokenExpiry,
	smtpTokenName,
	smtpTokenRequest,
	type StoredSmtpToken,
	TOKEN_CREATOR_PERMISSION,
} from "./cloudflare-smtp-utils";

/** A message safe to show to the admin as it is, with optional manual steps. */
export class SmtpSetupError extends Error {
	constructor(message: string, readonly status = 400, readonly manualSteps?: string[]) {
		super(message);
	}
}

type SmtpAccount = { domainId: string; hostname: string; accountId: string; cfEnv: CloudflareEnv };

/**
 * The Cloudflare account that sends for a domain of this admin and the env to call it with: the stored token for a
 * domain in another account, the installation's own credentials otherwise.
 */
async function resolveAccount(env: CloudflareEnv, ownerUserId: string, domainId: string): Promise<SmtpAccount> {
	const [domain] = await getDb(env).select({ id: domains.id, hostname: domains.hostname, zoneId: domains.zoneId, sendingProvider: domains.sendingProvider })
		.from(domains).where(and(eq(domains.id, domainId), eq(domains.userId, ownerUserId))).limit(1);
	if (!domain) throw new SmtpSetupError("Domain not found", 404);
	const external = await externalSendingConfig(env, domain.id);
	if (external) return { domainId: domain.id, hostname: domain.hostname, accountId: external.accountId, cfEnv: externalCloudflareEnv(env, external.token) };
	if (domain.sendingProvider !== "cloudflare" || !/^[0-9a-f]{32}$/.test(domain.zoneId)) {
		throw new SmtpSetupError(`${domain.hostname} does not send through Cloudflare Email Service, so Cloudflare SMTP cannot send as it. Switch its sending provider to Cloudflare on the Domains page first.`, 409);
	}
	const zone = await cfRequest<{ account?: { id?: string } }>(env, `/zones/${domain.zoneId}`).catch((error: unknown) => {
		throw new SmtpSetupError(`Cannot read the Cloudflare zone of ${domain.hostname}: ${(error as Error).message}`, 502);
	});
	const accountId = zone.account?.id;
	if (!accountId) throw new SmtpSetupError(`Cloudflare did not say which account owns ${domain.hostname}`, 502);
	return { domainId: domain.id, hostname: domain.hostname, accountId, cfEnv: env };
}

async function domainAddresses(env: CloudflareEnv, domainId: string, hostname: string): Promise<string[]> {
	const db = getDb(env);
	const [boxes, aliases] = await Promise.all([
		db.select({ localPart: mailboxes.localPart }).from(mailboxes).where(eq(mailboxes.domainId, domainId)),
		db.select({ localPart: mailboxAliases.localPart }).from(mailboxAliases).where(eq(mailboxAliases.domainId, domainId)),
	]);
	return [...new Set([...boxes, ...aliases].map((row) => `${row.localPart}@${hostname}`))].sort();
}

/** Host, port, user and the addresses that can send; never a secret. */
export async function getSmtpSettings(env: CloudflareEnv, ownerUserId: string, domainId: string) {
	const account = await resolveAccount(env, ownerUserId, domainId);
	return smtpSettings(account.hostname, account.accountId, await domainAddresses(env, account.domainId, account.hostname));
}

function recordKey(tokenId: string) {
	return `${SMTP_RECORD_PLUGIN}/${SMTP_RECORD_COLLECTION}/${tokenId}`;
}

function isPermissionError(error: unknown) {
	return error instanceof CloudflareApiError && (error.status === 403 || error.status === 401 || error.errors.some((item) => item.code === 9109 || item.code === 10000));
}

/**
 * Makes an account-owned Cloudflare token with Email Sending Edit only, in the account that owns the domain, and
 * returns its value once. MailDesign keeps only its id and name, so it can list and revoke it later.
 */
export async function createSmtpToken(env: CloudflareEnv, ownerUserId: string, domainId: string, input: { name?: unknown; expiresInDays?: unknown }) {
	const account = await resolveAccount(env, ownerUserId, domainId);
	const name = smtpTokenName(input.name, account.hostname);
	if (!name) throw new SmtpSetupError("Use a name of at most 120 letters, digits, spaces and . _ - @ : ( ) /");
	const expiresOn = smtpTokenExpiry(input.expiresInDays);
	if (expiresOn === undefined) throw new SmtpSetupError("expiresInDays must be a whole number from 1 to 3650, or 0 for no expiry");
	const manual = manualTokenSteps(account.accountId, account.hostname);

	let groups: PermissionGroup[];
	try {
		groups = await cfRequest<PermissionGroup[]>(account.cfEnv, `/accounts/${account.accountId}/tokens/permission_groups`);
	} catch (error) {
		if (isPermissionError(error)) {
			throw new SmtpSetupError(`The Cloudflare token MailDesign uses for ${account.hostname} cannot create tokens. Add the permission "${TOKEN_CREATOR_PERMISSION}" to it, or create the SMTP token by hand.`, 403, manual);
		}
		throw new SmtpSetupError(`Cloudflare refused to list token permissions: ${(error as Error).message}`, 502, manual);
	}
	const group = pickEmailSendingPermissionGroup(groups);
	if (!group) throw new SmtpSetupError("Cloudflare offers no Email Sending permission for this account. Is Email Service available there?", 502, manual);

	let created: { id: string; value: string; name: string; expires_on?: string | null };
	try {
		created = await cfRequest(account.cfEnv, `/accounts/${account.accountId}/tokens`, {
			method: "POST",
			body: JSON.stringify(smtpTokenRequest(name, account.accountId, group.id, expiresOn)),
		});
	} catch (error) {
		if (isPermissionError(error)) {
			throw new SmtpSetupError(`The Cloudflare token MailDesign uses for ${account.hostname} cannot create tokens. Add the permission "${TOKEN_CREATOR_PERMISSION}" to it, or create the SMTP token by hand.`, 403, manual);
		}
		throw new SmtpSetupError(`Cloudflare refused to create the token: ${(error as Error).message}`, 502, manual);
	}

	const stored: StoredSmtpToken = {
		tokenId: created.id,
		name: created.name ?? name,
		domainId: account.domainId,
		hostname: account.hostname,
		accountId: account.accountId,
		createdBy: ownerUserId,
		createdAt: new Date().toISOString(),
		expiresOn: created.expires_on ?? expiresOn,
	};
	await getDb(env).insert(pluginRecords).values({
		id: recordKey(created.id),
		pluginId: SMTP_RECORD_PLUGIN,
		collection: SMTP_RECORD_COLLECTION,
		recordId: created.id,
		data: JSON.stringify(stored),
		indexKey: account.domainId,
		updatedAt: new Date(),
	});
	await createAuditLog(env, { actorUserId: ownerUserId, action: "smtp.token_created", metadata: { hostname: account.hostname, accountId: account.accountId, tokenId: created.id, name: stored.name } });
	return {
		token: { id: created.id, name: stored.name, expiresOn: stored.expiresOn },
		password: created.value,
		settings: smtpSettings(account.hostname, account.accountId, await domainAddresses(env, account.domainId, account.hostname)),
		warning: "This password is shown only once and is not stored by MailDesign. Give it to the app now. It can send as any onboarded domain of this Cloudflare account.",
	};
}

/** The SMTP tokens made here for a domain (never their values). */
export async function listSmtpTokens(env: CloudflareEnv, ownerUserId: string, domainId: string) {
	const account = await resolveAccount(env, ownerUserId, domainId);
	const rows = await getDb(env).select({ data: pluginRecords.data }).from(pluginRecords)
		.where(and(eq(pluginRecords.pluginId, SMTP_RECORD_PLUGIN), eq(pluginRecords.collection, SMTP_RECORD_COLLECTION), eq(pluginRecords.indexKey, account.domainId)));
	return rows.flatMap((row) => {
		try {
			const token = JSON.parse(row.data) as StoredSmtpToken;
			return [{ id: token.tokenId, name: token.name, createdAt: token.createdAt, expiresOn: token.expiresOn }];
		} catch {
			return [];
		}
	});
}

/** Deletes a token made here from Cloudflare, then forgets it. Tokens made by hand are not touched. */
export async function revokeSmtpToken(env: CloudflareEnv, ownerUserId: string, domainId: string, tokenId: string) {
	const account = await resolveAccount(env, ownerUserId, domainId);
	const db = getDb(env);
	const [row] = await db.select({ data: pluginRecords.data }).from(pluginRecords).where(eq(pluginRecords.id, recordKey(tokenId))).limit(1);
	const stored = row ? (JSON.parse(row.data) as StoredSmtpToken) : null;
	if (!stored || stored.domainId !== account.domainId) throw new SmtpSetupError("SMTP token not found for this domain. Only tokens created by MailDesign can be revoked here.", 404);
	try {
		await cfRequest(account.cfEnv, `/accounts/${stored.accountId}/tokens/${encodeURIComponent(tokenId)}`, { method: "DELETE" });
	} catch (error) {
		// Already gone in Cloudflare: forget it here too.
		if (!(error instanceof CloudflareApiError && error.status === 404)) {
			if (isPermissionError(error)) throw new SmtpSetupError(`The Cloudflare token MailDesign uses for ${account.hostname} cannot delete tokens ("${TOKEN_CREATOR_PERMISSION}"). Delete "${stored.name}" in the dashboard.`, 403, manualTokenSteps(stored.accountId, stored.hostname).slice(0, 1));
			throw new SmtpSetupError(`Cloudflare refused to delete the token: ${(error as Error).message}`, 502);
		}
	}
	await db.delete(pluginRecords).where(eq(pluginRecords.id, recordKey(tokenId)));
	await createAuditLog(env, { actorUserId: ownerUserId, action: "smtp.token_revoked", metadata: { hostname: account.hostname, tokenId, name: stored.name } });
	return { revoked: tokenId };
}
