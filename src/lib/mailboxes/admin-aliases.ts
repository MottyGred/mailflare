import { and, eq, ne, or } from "drizzle-orm";
import { getDb } from "@/db";
import { domains, mailboxAliases, mailboxes, users } from "@/db/schema";
import { deleteEmailRoutingRuleForAddress, ensureEmailRoutingRuleToWorker } from "@/lib/cloudflare-api";
import { isReportAddressReserved } from "@/lib/deliverability/report-address";
import { normalizeRecipientLocalPart } from "@/lib/email/recipient-address";
import { newId } from "@/lib/ids";
import { createAuditLog } from "@/lib/mailboxes/audit";
import { findAllDomainsMailboxFor } from "@/lib/mailboxes/domain-addresses";
import { createMailboxAliasSchema } from "@/lib/validators";

/**
 * Aliases of a mailbox for an admin API key (MCP `manage_mailboxes`): the same rules as the Email app's aliases screen,
 * limited like `/api/v1/mailboxes` to mailboxes of the key's owner and of accounts it created, on domains it owns.
 */
export class AliasError extends Error {
	constructor(message: string, readonly status = 400) {
		super(message);
	}
}

async function managedMailbox(env: CloudflareEnv, adminId: string, mailboxId: string) {
	const [mailbox] = await getDb(env).select({ id: mailboxes.id, domainId: mailboxes.domainId, localPart: mailboxes.localPart })
		.from(mailboxes).innerJoin(users, eq(mailboxes.userId, users.id))
		.where(and(eq(mailboxes.id, mailboxId), or(eq(users.id, adminId), eq(users.createdByUserId, adminId)))).limit(1);
	if (!mailbox) throw new AliasError("Mailbox not found", 404);
	return mailbox;
}

export async function listAdminMailboxAliases(env: CloudflareEnv, adminId: string, mailboxId: string) {
	await managedMailbox(env, adminId, mailboxId);
	const rows = await getDb(env).select({
		id: mailboxAliases.id, domainId: mailboxAliases.domainId, localPart: mailboxAliases.localPart,
		hostname: domains.hostname, label: mailboxAliases.label, enabled: mailboxAliases.enabled,
	}).from(mailboxAliases).innerJoin(domains, eq(mailboxAliases.domainId, domains.id)).where(eq(mailboxAliases.mailboxId, mailboxId));
	return rows.map((row) => ({ ...row, address: `${row.localPart}@${row.hostname}` }));
}

export async function addAdminMailboxAlias(env: CloudflareEnv, adminId: string, mailboxId: string, input: unknown) {
	await managedMailbox(env, adminId, mailboxId);
	const parsed = createMailboxAliasSchema.safeParse(input);
	if (!parsed.success) throw new AliasError("Pass data { domainId, localPart } with a valid alias username");
	const db = getDb(env);
	const [domain] = await db.select({ id: domains.id, hostname: domains.hostname, zoneId: domains.zoneId, receivingProvider: domains.receivingProvider })
		.from(domains).where(and(eq(domains.id, parsed.data.domainId), eq(domains.userId, adminId), eq(domains.status, "active"))).limit(1);
	if (!domain) throw new AliasError("Domain not found", 404);
	const { localPart } = parsed.data;
	if (await isReportAddressReserved(env, domain.id, localPart)) throw new AliasError("This address is reserved for DMARC reports", 409);
	// Routing matches normalized local parts, so conflicts must too.
	const normalized = normalizeRecipientLocalPart(localPart);
	const [domainMailboxes, domainAliases] = await Promise.all([
		db.select({ localPart: mailboxes.localPart }).from(mailboxes).where(eq(mailboxes.domainId, domain.id)),
		db.select({ localPart: mailboxAliases.localPart }).from(mailboxAliases).where(eq(mailboxAliases.domainId, domain.id)),
	]);
	if (domainMailboxes.some((row) => normalizeRecipientLocalPart(row.localPart) === normalized)) throw new AliasError("A mailbox already uses this address", 409);
	if (domainAliases.some((row) => normalizeRecipientLocalPart(row.localPart) === normalized)) throw new AliasError("An alias already uses this address", 409);
	if (await findAllDomainsMailboxFor(db, mailboxId, `${localPart}@${domain.hostname}`)) throw new AliasError("A mailbox already receives this address through \"use all domains\"", 409);

	const id = newId("als");
	const inserted = await db.insert(mailboxAliases).values({ id, mailboxId, domainId: domain.id, localPart, label: null, masked: false })
		.onConflictDoNothing().returning({ id: mailboxAliases.id });
	if (inserted.length === 0) throw new AliasError("An alias already uses this address", 409);
	// Worker routes only matter when Cloudflare receives this domain's mail directly; other domains resolve aliases at intake.
	if (domain.receivingProvider === "cloudflare") {
		try {
			await ensureEmailRoutingRuleToWorker(env, domain.zoneId, `${localPart}@${domain.hostname}`);
		} catch (error) {
			await db.delete(mailboxAliases).where(eq(mailboxAliases.id, id));
			throw new AliasError(`Failed to create the Cloudflare Email Routing rule: ${(error as Error).message}`, 502);
		}
	}
	await createAuditLog(env, { actorUserId: adminId, mailboxId, action: "mailbox.alias_created", metadata: { address: `${localPart}@${domain.hostname}`, via: "mcp" } });
	return { id, address: `${localPart}@${domain.hostname}` };
}

export async function removeAdminMailboxAlias(env: CloudflareEnv, adminId: string, mailboxId: string, aliasId: unknown) {
	await managedMailbox(env, adminId, mailboxId);
	if (typeof aliasId !== "string" || !aliasId) throw new AliasError("Pass data { aliasId }");
	const db = getDb(env);
	const [alias] = await db.select({
		id: mailboxAliases.id, localPart: mailboxAliases.localPart, hostname: domains.hostname,
		zoneId: domains.zoneId, receivingProvider: domains.receivingProvider,
	}).from(mailboxAliases).innerJoin(domains, eq(mailboxAliases.domainId, domains.id))
		.where(and(eq(mailboxAliases.id, aliasId), eq(mailboxAliases.mailboxId, mailboxId))).limit(1);
	if (!alias) throw new AliasError("Alias not found", 404);
	// Keep the Cloudflare rule while the address still reaches another mailbox through "use all domains".
	const [stillRouted] = await db.select({ id: mailboxes.id }).from(mailboxes)
		.where(and(eq(mailboxes.localPart, alias.localPart), eq(mailboxes.useAllDomains, true), eq(mailboxes.disabled, false), ne(mailboxes.id, mailboxId))).limit(1);
	if (!stillRouted && alias.receivingProvider === "cloudflare") {
		try {
			await deleteEmailRoutingRuleForAddress(env, alias.zoneId, `${alias.localPart}@${alias.hostname}`);
		} catch (error) {
			throw new AliasError(`Failed to remove the Cloudflare Email Routing rule: ${(error as Error).message}`, 502);
		}
	}
	await db.delete(mailboxAliases).where(eq(mailboxAliases.id, alias.id));
	await createAuditLog(env, { actorUserId: adminId, mailboxId, action: "mailbox.alias_deleted", metadata: { address: `${alias.localPart}@${alias.hostname}`, via: "mcp" } });
	return { removed: alias.id };
}
