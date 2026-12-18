import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { domains } from "@/db/schema";
import { getEmailAddress } from "@/lib/email/address";
import { findMailConnector, mailConnector, MissingConnectorError } from "@/lib/mail-connectors/registry";
import type { OutboundProviderConfig, OutboundProviderMessage } from "@/lib/email/outbound-provider-types";
import { EXTERNAL_CLOUDFLARE_PROVIDER } from "@/lib/domains/external-cloudflare-utils";

/**
 * Each domain picks its own sender: a provider connector (Cloudflare Email Sending, Resend, Amazon SES), or none
 * (receive-only).
 */
export async function getOutboundProviderConfig(env: CloudflareEnv, fromAddress: string): Promise<OutboundProviderConfig> {
	const hostname = getEmailAddress(fromAddress).split("@")[1]?.toLowerCase();
	const [domain] = hostname
		? await getDb(env).select({ id: domains.id, provider: domains.sendingProvider }).from(domains).where(eq(domains.hostname, hostname)).limit(1)
		: [];
	if (!domain || domain.provider === "none") {
		throw new Error(`Sending is not set up for ${hostname ?? "this domain"}. Choose a sending provider on the Domains page.`);
	}
	// A domain on another Cloudflare account sends through that account (`external-cloudflare.ts`), not a connector.
	if (domain.provider === EXTERNAL_CLOUDFLARE_PROVIDER) {
		const { externalSendingConfig } = await import("@/lib/domains/external-cloudflare");
		const config = await externalSendingConfig(env, domain.id);
		if (!config) throw new Error(`The Cloudflare account connection of ${hostname} is missing. Remove the domain and add it again.`);
		return { provider: EXTERNAL_CLOUDFLARE_PROVIDER, config };
	}
	const { connector, host } = mailConnector(env, domain.provider);
	return { provider: domain.provider, config: await connector.configure(host) };
}

export async function sendThroughProvider(
	_env: CloudflareEnv,
	config: OutboundProviderConfig,
	message: OutboundProviderMessage,
	idempotencyKey?: string,
): Promise<{ messageId: string }> {
	if (config.provider === EXTERNAL_CLOUDFLARE_PROVIDER) {
		const { sendThroughExternalCloudflare } = await import("@/lib/domains/external-cloudflare");
		return sendThroughExternalCloudflare(config.config as { accountId: string; token: string }, message);
	}
	const connector = findMailConnector(config.provider);
	if (!connector) throw new MissingConnectorError(config.provider);
	return connector.send(config.config, message, idempotencyKey);
}
