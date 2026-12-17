import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pluginRecords } from "@/db/schema";
import { cleanTemplateBrand, type StoredTemplateBrand } from "./template-brand-utils";

export { cleanTemplateBrand, type StoredTemplateBrand };

/**
 * The professional-template brand (company, colours, logo, contacts) per user
 * and mailbox, kept on the server so every device of the account (web, phone
 * app, desktop app) shows the same one. Stored as `plugin_records` rows:
 * `core-pro-templates/brand/<userId>:<mailboxId>`, index key = user id.
 */
const PLUGIN = "core-pro-templates";
const COLLECTION = "brand";

function recordId(userId: string, mailboxId: string) {
	return `${userId}:${mailboxId}`;
}

/** Every saved brand of the user, by mailbox id. */
export async function listTemplateBrands(env: Pick<CloudflareEnv, "DB">, userId: string): Promise<Record<string, StoredTemplateBrand>> {
	const rows = await getDb(env).select({ recordId: pluginRecords.recordId, data: pluginRecords.data }).from(pluginRecords)
		.where(and(eq(pluginRecords.pluginId, PLUGIN), eq(pluginRecords.collection, COLLECTION), eq(pluginRecords.indexKey, userId)));
	const brands: Record<string, StoredTemplateBrand> = {};
	for (const row of rows) {
		const mailboxId = row.recordId.slice(userId.length + 1);
		try {
			const brand = cleanTemplateBrand(JSON.parse(row.data));
			if (mailboxId && brand) brands[mailboxId] = brand;
		} catch {
			// A damaged row reads as no brand.
		}
	}
	return brands;
}

export async function saveTemplateBrand(env: Pick<CloudflareEnv, "DB">, userId: string, mailboxId: string, brand: StoredTemplateBrand): Promise<void> {
	const data = JSON.stringify(brand);
	const record = recordId(userId, mailboxId);
	const now = new Date();
	await getDb(env).insert(pluginRecords).values({
		id: `${PLUGIN}/${COLLECTION}/${record}`,
		pluginId: PLUGIN,
		collection: COLLECTION,
		recordId: record,
		data,
		indexKey: userId,
		updatedAt: now,
	}).onConflictDoUpdate({ target: pluginRecords.id, set: { data, updatedAt: now } });
}
