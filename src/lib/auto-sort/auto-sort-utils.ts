import { getMailHeader, type MailHeaders } from "@/lib/email/bulk-mail";
import { registrableDomain } from "@/lib/spam/domain-utils";

/** Where automatic sorting can file an inbound message. `null` keeps it in the inbox. */
export type AutoSortKind = "promotions" | "social" | "notifications";

/** Folder each kind files into, per mailbox. An existing folder with the same name is reused. */
export const AUTO_SORT_FOLDERS: Record<AutoSortKind, { name: string; color: string }> = {
	promotions: { name: "Promociones", color: "#c4069f" },
	social: { name: "Redes sociales", color: "#755bcf" },
	notifications: { name: "Notificaciones", color: "#1994d2" },
};

/** Kinds that arrive without a push notification. Notifications keep theirs (sign-in codes, alerts). */
export function isSilentAutoSort(kind: AutoSortKind | null | undefined): boolean {
	return kind === "promotions" || kind === "social";
}

/** Social networks, matched on the registrable domain of the sender. */
const SOCIAL_DOMAINS = new Set([
	"linkedin.com", "facebook.com", "facebookmail.com", "instagram.com", "twitter.com", "x.com",
	"tiktok.com", "pinterest.com", "youtube.com", "reddit.com", "redditmail.com", "threads.net",
	"snapchat.com", "discord.com", "discordapp.com", "telegram.org", "quora.com", "tumblr.com",
	"nextdoor.com", "meetup.com", "behance.net", "dribbble.com", "vk.com", "bsky.app",
]);

/**
 * Hosts whose mail is account or service notices. Matched on the full sender host first (so
 * `developers.facebook.com` beats the social list), then on the registrable domain.
 */
const NOTIFICATION_HOSTS = new Set([
	"developers.facebook.com", "business.facebook.com", "accounts.google.com", "security.facebookmail.com",
]);
const NOTIFICATION_DOMAINS = new Set([
	"github.com", "gitlab.com", "bitbucket.org", "atlassian.net", "atlassian.com", "vercel.com", "netlify.com",
	"cloudflare.com", "digitalocean.com", "hostinger.com", "godaddy.com", "namecheap.com", "aws.amazon.com",
	"amazonaws.com", "stripe.com", "paypal.com", "microsoft.com", "microsoftonline.com", "office.com",
	"apple.com", "icloud.com", "google.com", "firebase.google.com", "zoom.us", "slack.com", "notion.so",
	"figma.com", "docusign.net", "dropbox.com", "supabase.io", "supabase.com", "sentry.io", "coolify.io",
]);

/** Local parts of machine senders: `no-reply@`, `notifications@`, `alerts@`, `security@` and the like. */
const NOTIFICATION_LOCAL = /^(do[-_.]?not[-_.]?reply|no[-_.]?reply|noreply|notifications?|notify|alerts?|security|account(s)?|mailer[-_.]?daemon|postmaster|billing|invoice(s)?|receipts?|verify|verification)([-_.+].*)?$/;

/** Sender hosts used by marketing platforms: `email.brand.com`, `news.brand.com`, `market.temuemail.com`. */
const MARKETING_HOST = /^(e|em|email|emails|mail\d*|mailing|news|newsletter|newsletters|promo|promos|promotions?|marketing|market|shop|offers?|deals?|info|hello|members|reply|engage|campaign|crm)\./;
const MARKETING_LOCAL = /^(news|newsletter|newsletters|promo|promos|promotions?|marketing|offers?|deals?|ofertas|noticias|boletin)([-_.+].*)?$/;

export type AutoSortInput = {
	/** From header value or bare address. */
	from: string;
	headers?: MailHeaders | null;
	/** Whether the message carries an unsubscribe header or footer link. */
	hasUnsubscribe?: boolean;
	/** `messages.category` from the Promotions classifier. */
	category?: string | null;
	/** The sender is someone the user saved or wrote to. */
	correspondent?: boolean;
	/** The message answers another one (`In-Reply-To` set). */
	isReply?: boolean;
	/** Hostnames this installation hosts; their mail stays in the inbox. */
	ownDomains?: ReadonlySet<string>;
	/** Per-sender choice saved by the user (`mailbox_sender_preferences.category_override`). */
	override?: "inbox" | "promotions" | null;
};

function senderParts(from: string): { local: string; host: string } | null {
	const match = from.match(/<\s*([^<>\s]+@[^<>\s]+)\s*>/) ?? from.match(/([^\s<>"']+@[^\s<>"']+)/);
	const address = match?.[1]?.toLowerCase().replace(/[.,;]+$/, "");
	if (!address) return null;
	const at = address.lastIndexOf("@");
	if (at <= 0 || at === address.length - 1) return null;
	return { local: address.slice(0, at), host: address.slice(at + 1) };
}

/**
 * Decides which automatic folder a received message belongs in, or `null` for the inbox.
 * People come first: correspondents, replies, the installation's own domains and the user's
 * "always Inbox" choice never leave the inbox. Then social networks, service notices and
 * promotions, in that order, so a LinkedIn digest is social and a GitHub alert a notification
 * even though both carry unsubscribe headers.
 */
export function decideAutoSort(input: AutoSortInput): AutoSortKind | null {
	if (input.override === "inbox") return null;
	const sender = senderParts(input.from);
	if (!sender) return null;
	const domain = registrableDomain(sender.host);
	if (input.ownDomains && (input.ownDomains.has(sender.host) || input.ownDomains.has(domain))) return null;
	if (input.override === "promotions") return "promotions";
	if (input.correspondent || input.isReply) return null;

	if (NOTIFICATION_HOSTS.has(sender.host)) return "notifications";
	if (SOCIAL_DOMAINS.has(domain)) return "social";
	if (NOTIFICATION_DOMAINS.has(domain) || NOTIFICATION_DOMAINS.has(sender.host)) return "notifications";

	const autoSubmitted = getMailHeader(input.headers, "auto-submitted").toLowerCase();
	const marketingSender = MARKETING_HOST.test(sender.host) || MARKETING_LOCAL.test(sender.local);
	if (input.category === "promotions") return "promotions";
	if (input.hasUnsubscribe && (marketingSender || !NOTIFICATION_LOCAL.test(sender.local))) return "promotions";
	if (NOTIFICATION_LOCAL.test(sender.local) || (autoSubmitted && autoSubmitted !== "no")) return "notifications";
	return null;
}
