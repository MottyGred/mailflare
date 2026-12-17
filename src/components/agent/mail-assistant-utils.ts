/**
 * Pure helpers for the assistant in the phone and desktop views. Tested in
 * tests/mail-assistant.test.mjs.
 */
import { desktopHref } from "../desktop/desktop-utils";

export type MailAssistantLayout = "phone" | "desktop";

const MESSAGE_LINK = /^\/(?:inbox|archived|sent|spam|trash|starred|snoozed|promotions|scheduled)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/;

/**
 * Where an email link from the chat should open in this view, or null to let it
 * through. Drafts and every other link keep their own address.
 */
export function assistantLinkTarget(href: string, layout: MailAssistantLayout): string | null {
	const match = MESSAGE_LINK.exec(href);
	if (!match) return null;
	return layout === "phone" ? `/m/mail/${match[1]}` : desktopHref(match[1]);
}
