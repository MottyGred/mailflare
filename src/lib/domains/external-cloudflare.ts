import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { domains, pluginRecords } from "@/db/schema";
import { cfRequest, deleteSendingSubdomain, disableEmailRouting, findZoneByHostname } from "@/lib/cloudflare-api";
import { createAuditLog } from "@/lib/mailboxes/audit";
import { provisionDomainOnCloudflare } from "@/lib/domains/provision";
import { rollbackDomainProvisioning } from "@/lib/domains/rollback";
import { restoreEmailRoutingCatchAll } from "@/lib/domains/catch-all-routing";
import { addDomainForUser } from "@/lib/domains/service";
import { sealSendAsSecret, sendAsEncryptionReady, unsealSendAsSecret } from "@/lib/send-as/secrets";
import type { OutboundProviderMessage } from "@/lib/email/outbound-provider-types";
import { RELAY_SCRIPT } from "./external-cloudflare-relay";
import {
	emailSendingBody,
	EXTERNAL_CLOUDFLARE_PROVIDER,
	EXTERNAL_RECORD_COLLECTION,
	EXTERNAL_RECORD_PLUGIN,
	externalCloudflareEnv,
	externalTokenContext,
	type ExternalCloudflareInput,
	RELAY_WORKER_NAME,
	relayUploadMetadata,
	sentMessageId,
	type StoredExternalCloudflare,
} from "./external-cloudflare-utils";

export { EXTERNAL_CLOUDFLARE_PROVIDER } from "./external-cloudflare-utils";

/** A message safe to show to the admin as it is. */
export class ExternalCloudflareError extends Error {
	constructor(message: string, readonly status = 400) {
		super(message);
	}
}

function recordKey(domainId: string) {
	return `${EXTERNAL_RECORD_PLUGIN}/${EXTERNAL_RECORD_COLLECTION}/${domainId}`;
}

export async function readExternalCloudflare(env: Pick<CloudflareEnv, "DB">, domainId: string): Promise<StoredExternalCloudflare | null> {
	const [row] = await getDb(env).select({ data: pluginRecords.data }).from(pluginRecords).where(eq(pluginRecords.id, recordKey(domainId))).limit(1);
	if (!row) return null;
	try {
		return JSON.parse(row.data) as StoredExternalCloudflare;
	} catch {
		return null;
	}
}

/** Ids of the domains that have a connection, for the Domains page. */
export async function listExternalCloudflareDomainIds(env: Pick<CloudflareEnv, "DB">): Promise<Set<string>> {
	const rows = await getDb(env).select({ recordId: pluginRecords.recordId }).from(pluginRecords)
		.where(and(eq(pluginRecords.pluginId, EXTERNAL_RECORD_PLUGIN), eq(pluginRecords.collection, EXTERNAL_RECORD_COLLECTION)));
	return new Set(rows.map((row) => row.recordId));
}

async function saveRecord(env: CloudflareEnv, domainId: string, hostname: string, value: StoredExternalCloudflare) {
	const data = JSON.stringify(value);
	const now = new Date();
	await getDb(env).insert(pluginRecords).values({
		id: recordKey(domainId),
		pluginId: EXTERNAL_RECORD_PLUGIN,
		collection: EXTERNAL_RECORD_COLLECTION,
		recordId: domainId,
		data,
		indexKey: hostname,
		updatedAt: now,
	}).onConflictDoUpdate({ target: pluginRecords.id, set: { data, indexKey: hostname, updatedAt: now } });
}

async function uploadRelay(env: CloudflareEnv, accountId: string, appUrl: string, secret: string) {
	const form = new FormData();
	form.append("metadata", new Blob([JSON.stringify(relayUploadMetadata(appUrl, secret))], { type: "application/json" }));
	form.append("relay.js", new Blob([RELAY_SCRIPT], { type: "application/javascript+module" }), "relay.js");
	// cfRequest sets a JSON content type; a multipart upload needs its own boundary, so it is sent directly.
	const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${RELAY_WORKER_NAME}`, {
		method: "PUT",
		headers: { Authorization: `Bearer ${env.CF_TOKEN}` },
		body: form,
		signal: AbortSignal.timeout(30_000),
	});
	const json = (await response.json().catch(() => null)) as { success?: boolean; errors?: { code: number; message: string }[] } | null;
	if (!json?.success) {
		const detail = json?.errors?.map((error) => `${error.code}: ${error.message}`).join("; ") || `HTTP ${response.status}`;
		throw new ExternalCloudflareError(`Could not upload the email relay Worker to that account (${detail}). The token needs Account · Workers Scripts · Edit.`);
	}
}

async function deleteRelay(env: CloudflareEnv, accountId: string) {
	await cfRequest(env, `/accounts/${accountId}/workers/scripts/${RELAY_WORKER_NAME}?force=true`, { method: "DELETE" });
}

/**
 * Adds a domain whose zone is in another Cloudflare account: checks the token, uploads the relay Worker, turns on Email
 * Routing with the catch-all to the relay and Email Sending there, then records the domain here as a manual zone that
 * sends through `EXTERNAL_CLOUDFLARE_PROVIDER`. Anything done on the other account is undone when a later step fails.
 */
export async function connectExternalCloudflareDomain(
	env: CloudflareEnv,
	userId: string,
	input: ExternalCloudflareInput,
	appUrl: string,
) {
	if (!sendAsEncryptionReady(env)) throw new ExternalCloudflareError("Set MAILFLARE_ENCRYPTION_KEY (at least 16 characters) on the server first: the token is stored encrypted with it.", 503);
	const secret = env.INBOUND_WEBHOOK_SECRET?.trim();
	if (!secret) throw new ExternalCloudflareError("Set INBOUND_WEBHOOK_SECRET on the server first: the relay signs every message with it.", 503);
	if (!/^https:\/\//.test(appUrl)) throw new ExternalCloudflareError("Open MailDesign over https to add this domain: the relay needs a public https address.");

	const db = getDb(env);
	const [taken] = await db.select({ id: domains.id }).from(domains).where(eq(domains.hostname, input.hostname)).limit(1);
	if (taken) throw new ExternalCloudflareError("This domain is already added. Remove it first to connect it to another Cloudflare account.", 409);

	const external = externalCloudflareEnv(env, input.token);
	const zone = await findZoneByHostname(external, input.hostname).catch((error: unknown) => {
		throw new ExternalCloudflareError(`That token cannot read the domain: ${(error as Error).message}`);
	});
	if (!zone) throw new ExternalCloudflareError(`No active zone named ${input.hostname} is reachable with that token. Check that the token includes this zone.`);

	await uploadRelay(external, input.accountId, appUrl, secret);
	let provisioned: Awaited<ReturnType<typeof provisionDomainOnCloudflare>>;
	try {
		provisioned = await provisionDomainOnCloudflare(external, input.hostname, { enableRouting: true, enableSending: true, replaceMxRecords: input.replaceMx });
	} catch (error) {
		await deleteRelay(external, input.accountId).catch((cleanup) => console.warn("external cloudflare: relay cleanup", cleanup));
		throw error;
	}

	let domainId: string | null = null;
	try {
		const added = await addDomainForUser(env, userId, input.hostname, { skipDns: true });
		domainId = added.domain.id;
		await db.update(domains).set({
			status: "active",
			routingEnabled: true,
			routingStatus: "external",
			sendingProvider: EXTERNAL_CLOUDFLARE_PROVIDER,
			sendingRequested: true,
			sendingEnabled: provisioned.sendingEnabled,
		}).where(eq(domains.id, domainId));
		await saveRecord(env, domainId, input.hostname, {
			accountId: input.accountId,
			zoneId: zone.id,
			zoneName: zone.name,
			token: await sealSendAsSecret(env, input.token, externalTokenContext(domainId, input.accountId)),
			relay: RELAY_WORKER_NAME,
			sendingSubdomainTag: provisioned.sendingSubdomainTag,
			enabledEmailRouting: provisioned.changes.enabledEmailRouting,
			createdAt: new Date().toISOString(),
		});
		await createAuditLog(env, { actorUserId: userId, action: "domain.external_cloudflare_connected", metadata: { hostname: input.hostname, accountId: input.accountId } });
	} catch (error) {
		await rollbackDomainProvisioning(external, provisioned.changes);
		await deleteRelay(external, input.accountId).catch((cleanup) => console.warn("external cloudflare: relay cleanup", cleanup));
		if (domainId) await db.delete(domains).where(eq(domains.id, domainId)).catch((cleanup) => console.warn("external cloudflare: domain cleanup", cleanup));
		throw error;
	}
	const [row] = await db.select().from(domains).where(eq(domains.id, domainId)).limit(1);
	return { domain: row!, sendingEnabled: provisioned.sendingEnabled };
}

async function unsealToken(env: CloudflareEnv, domainId: string, stored: StoredExternalCloudflare) {
	return unsealSendAsSecret(env, stored.token, externalTokenContext(domainId, stored.accountId));
}

/** What a domain with a connection sends through: its account and token. Null for every other domain. */
export async function externalSendingConfig(env: CloudflareEnv, domainId: string): Promise<{ accountId: string; token: string } | null> {
	const stored = await readExternalCloudflare(env, domainId);
	if (!stored) return null;
	return { accountId: stored.accountId, token: await unsealToken(env, domainId, stored) };
}

export async function sendThroughExternalCloudflare(config: { accountId: string; token: string }, message: OutboundProviderMessage): Promise<{ messageId: string }> {
	const body = emailSendingBody({
		...message,
		attachments: message.attachments?.map((attachment) => ({ ...attachment, content: toBase64(new Uint8Array(attachment.content)) })),
	});
	const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${config.accountId}/email/sending/send`, {
		method: "POST",
		headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) {
		const detail = await response.text().catch(() => "");
		throw new Error(`Cloudflare Email Sending failed (${response.status}): ${detail.slice(0, 300)}`);
	}
	// The mail is accepted at this point, so an unreadable body must not fail the send.
	const messageId = sentMessageId(await response.json().catch(() => null));
	return { messageId: messageId ?? `<${crypto.randomUUID()}@${message.from.split("@").pop()?.replace(/>.*$/, "") ?? "mailflare.local"}>` };
}

function toBase64(bytes: Uint8Array): string {
	let binary = "";
	for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	return btoa(binary);
}

/**
 * Undoes what the connection set up on the other account (catch-all, Email Routing if it turned it on, the sending
 * subdomain, the relay) and forgets it. Best effort: the domain is removed here either way.
 */
export async function disconnectExternalCloudflare(env: CloudflareEnv, domainId: string): Promise<void> {
	const stored = await readExternalCloudflare(env, domainId);
	if (!stored) return;
	try {
		const external = externalCloudflareEnv(env, await unsealToken(env, domainId, stored));
		const steps: [string, () => Promise<unknown>][] = [
			["catch-all", () => restoreEmailRoutingCatchAll(external, stored.zoneId, null)],
			...(stored.enabledEmailRouting ? [["email routing", () => disableEmailRouting(external, stored.zoneId)] as [string, () => Promise<unknown>]] : []),
			...(stored.sendingSubdomainTag ? [["sending subdomain", () => deleteSendingSubdomain(external, stored.zoneId, stored.sendingSubdomainTag!)] as [string, () => Promise<unknown>]] : []),
			["relay", () => deleteRelay(external, stored.accountId)],
		];
		for (const [label, run] of steps) await run().catch((error) => console.warn(`external cloudflare cleanup: ${label}`, error));
	} catch (error) {
		console.warn("external cloudflare cleanup", error);
	}
	await getDb(env).delete(pluginRecords).where(eq(pluginRecords.id, recordKey(domainId)));
}
