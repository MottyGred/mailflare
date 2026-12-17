/**
 * Pure helpers for the desktop view at /escritorio, the three-column screen the
 * installed MailDesign app (PWA on Windows, macOS or Linux) opens. No React, no
 * fetch: tested in tests/desktop-view.test.mjs.
 */
import { mobilePathFor } from "../mobile/mobile-utils";

export const DESKTOP_PATH = "/escritorio";

/** Narrower than this, the installed app shows the phone view instead of three columns. */
export const DESKTOP_MIN_WIDTH = 900;

const MESSAGE_ID = /^[A-Za-z0-9_-]+$/;

function settingsSuffix(search: string, extra?: Record<string, string>): string {
	const params = new URLSearchParams(extra);
	const settings = new URLSearchParams(search).get("settings");
	if (settings !== null) params.set("settings", settings);
	const text = params.toString();
	return text ? `?${text}` : "";
}

/** The conversation `?id=` names in the desktop view, when it looks like a message id. */
export function desktopMessageId(search: string): string | null {
	const id = new URLSearchParams(search).get("id");
	return id && MESSAGE_ID.test(id) ? id : null;
}

/** The desktop view's address for an open conversation (or none). */
export function desktopHref(messageId: string | null, search = ""): string {
	return `${DESKTOP_PATH}${settingsSuffix(search, messageId ? { id: messageId } : undefined)}`;
}

/**
 * Where the installed app (a PWA in its own window) should be instead of the
 * screen it opened: wide windows get the desktop view, narrow ones the phone
 * view. The landing page, the inbox and a message link both have one; every
 * other screen stays as it is. Settings (?settings=) are kept.
 */
export function installedPathFor(pathname: string, search: string, width: number): string | null {
	const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
	if (width >= DESKTOP_MIN_WIDTH) {
		if (path === "/" || path === "/inbox" || path === "/m") return desktopHref(null, search);
		const message = /^\/(?:inbox|m\/mail)\/([A-Za-z0-9_-]+)$/.exec(path);
		if (message) return desktopHref(message[1], search);
		return null;
	}
	if (path === DESKTOP_PATH) {
		const id = desktopMessageId(search);
		return id ? `/m/mail/${id}${settingsSuffix(search)}` : `/m${settingsSuffix(search)}`;
	}
	return mobilePathFor(path, search);
}

/**
 * Where a computer's browser tab should be instead: wide windows open the
 * inbox and message links in the desktop view too, without installing.
 * Narrow tabs (phones, split windows) keep the screen they asked for.
 */
export function browserPathFor(pathname: string, search: string, width: number): string | null {
	return width >= DESKTOP_MIN_WIDTH ? installedPathFor(pathname, search, width) : null;
}

/** The ids from `anchor` to `target` in list order, both included (Shift-click). Just `target` when the anchor is gone. */
export function rangeBetween(order: string[], anchor: string | null, target: string): string[] {
	const end = order.indexOf(target);
	const start = anchor ? order.indexOf(anchor) : -1;
	if (end < 0) return [];
	if (start < 0) return [target];
	return order.slice(Math.min(start, end), Math.max(start, end) + 1);
}
