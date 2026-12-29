/**
 * Pure helpers for the phone view at /m, the screens the ADesign Mail app
 * (mobile/) opens. No React, no fetch: tested in tests/mobile-view.test.mjs.
 */

export type DayGroup = "today" | "yesterday" | "week" | "older";

/** Calendar day of `date` in `timeZone`, as YYYY-MM-DD. */
export function dayKey(date: Date, timeZone: string): string {
	const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
	const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
	return `${get("year")}-${get("month")}-${get("day")}`;
}

function dayNumber(key: string): number {
	const [year, month, day] = key.split("-").map(Number);
	return Math.round(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Which heading a message sits under in the list: today, yesterday, the last seven days or older. */
export function dayGroup(createdAt: string | Date, now: Date, timeZone: string): DayGroup {
	const diff = dayNumber(dayKey(now, timeZone)) - dayNumber(dayKey(new Date(createdAt), timeZone));
	if (diff <= 0) return "today";
	if (diff === 1) return "yesterday";
	if (diff < 7) return "week";
	return "older";
}

/** Splits an ordered list into consecutive runs with the same group, keeping order. */
export function groupByDay<T extends { createdAt: string }>(items: T[], now: Date, timeZone: string): Array<{ group: DayGroup; items: T[] }> {
	const result: Array<{ group: DayGroup; items: T[] }> = [];
	for (const item of items) {
		const group = dayGroup(item.createdAt, now, timeZone);
		const last = result[result.length - 1];
		if (last && last.group === group) last.items.push(item);
		else result.push({ group, items: [item] });
	}
	return result;
}

/**
 * Where the app should be instead of a classic screen: the inbox and a message
 * opened from a notification have phone versions. Everything else stays as is.
 */
export function mobilePathFor(pathname: string, search = ""): string | null {
	// Settings open as a modal named by ?settings=; the phone view shows the same modal.
	const settings = new URLSearchParams(search).get("settings");
	const keep = settings === null ? "" : `?${new URLSearchParams({ settings }).toString()}`;
	if (pathname === "/" || pathname === "/inbox") return `/m${keep}`;
	const message = /^\/inbox\/([A-Za-z0-9_-]+)\/?$/.exec(pathname);
	if (message) return `/m/mail/${message[1]}${keep}`;
	return null;
}

/** The seven days (Monday first) of the week holding `anchor`, as YYYY-MM-DD keys. */
export function weekKeys(anchorKey: string): string[] {
	const [year, month, day] = anchorKey.split("-").map(Number);
	const anchor = new Date(Date.UTC(year, month - 1, day));
	const offset = (anchor.getUTCDay() + 6) % 7;
	return Array.from({ length: 7 }, (_, index) => {
		const date = new Date(anchor);
		date.setUTCDate(anchor.getUTCDate() - offset + index);
		return date.toISOString().slice(0, 10);
	});
}

/** Moves a YYYY-MM-DD key by whole days. */
export function shiftDayKey(key: string, days: number): string {
	const [year, month, day] = key.split("-").map(Number);
	const date = new Date(Date.UTC(year, month - 1, day + days));
	return date.toISOString().slice(0, 10);
}

const DATE_FIELDS = ["startsAt", "endsAt", "repeatUntil", "lastRemindedStart", "recurrenceId", "createdAt", "updatedAt"];

/** Calendar rows arrive as JSON; the expander reads their times as Dates. */
export function reviveEventRow<T extends Record<string, unknown>>(row: T): T {
	const copy: Record<string, unknown> = { ...row };
	for (const field of DATE_FIELDS) {
		const value = copy[field];
		if (typeof value === "string" || typeof value === "number") copy[field] = new Date(value);
	}
	return copy as T;
}

export function reviveOverrides(overrides: Record<string, Array<{ occurrenceMs: number; startsAt: string; endsAt: string }>> | undefined) {
	const map = new Map<string, Array<{ occurrenceMs: number; startsAt: Date; endsAt: Date }>>();
	for (const [id, rows] of Object.entries(overrides ?? {})) {
		map.set(id, rows.map((row) => ({ occurrenceMs: row.occurrenceMs, startsAt: new Date(row.startsAt), endsAt: new Date(row.endsAt) })));
	}
	return map;
}

/** Initials for a person or address: "Laura Martínez" → "LM", "ventas@x.do" → "V". */
export function initialsFor(name: string): string {
	const words = name.replace(/@.*$/, "").split(/[\s._-]+/).filter(Boolean);
	const letters = words.slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "");
	return letters.join("") || "?";
}

/** The places the phone view can list: the inbox, a built-in view or one of the mailbox's folders. */
export type MobileSystemBox = "inbox" | "starred" | "sent" | "drafts" | "archived" | "spam" | "trash";
export type MobileBox = { kind: "system"; id: MobileSystemBox } | { kind: "folder"; id: string; name: string; color: string };

export const MOBILE_SYSTEM_BOXES: MobileSystemBox[] = ["inbox", "starred", "sent", "drafts", "archived", "spam", "trash"];
export const INBOX_BOX: MobileBox = { kind: "system", id: "inbox" };

/** Query parameters for /api/messages that list `box` (the same filters as the web's views). */
export function boxQuery(box: MobileBox): Record<string, string> {
	if (box.kind === "folder") return { status: "received", folderId: box.id };
	switch (box.id) {
		case "inbox": return { status: "received" };
		case "starred": return { starred: "true" };
		case "sent": return { status: "sent" };
		case "drafts": return { status: "draft" };
		default: return { status: box.id };
	}
}

/** Same box? Folders compare by id. */
export function sameBox(a: MobileBox, b: MobileBox): boolean {
	return a.kind === b.kind && a.id === b.id;
}

/** What swiping a row left does in `box`: archive from the inbox and folders, delete a draft, put back in the inbox elsewhere. */
export function leftSwipeAction(box: MobileBox): "archive" | "inbox" | "delete" | null {
	if (box.kind === "folder") return "archive";
	if (box.id === "inbox" || box.id === "starred") return "archive";
	if (box.id === "archived" || box.id === "spam" || box.id === "trash") return "inbox";
	if (box.id === "drafts") return "delete";
	return null;
}

/** Reads a saved box back, falling back to the inbox for anything unexpected. */
export function parseStoredBox(value: string | null): MobileBox {
	if (!value) return INBOX_BOX;
	try {
		const parsed = JSON.parse(value) as Partial<MobileBox> & { name?: unknown; color?: unknown };
		if (parsed.kind === "system" && MOBILE_SYSTEM_BOXES.includes(parsed.id as MobileSystemBox)) return { kind: "system", id: parsed.id as MobileSystemBox };
		if (parsed.kind === "folder" && typeof parsed.id === "string" && typeof parsed.name === "string" && typeof parsed.color === "string") {
			return { kind: "folder", id: parsed.id, name: parsed.name, color: parsed.color };
		}
	} catch {
		// Not JSON: start from the inbox.
	}
	return INBOX_BOX;
}

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", zwnj: "", zwj: "", shy: "", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", copy: "©", reg: "®", trade: "™", euro: "€" };

/**
 * A list preview as people read it: HTML entities some senders leave in the
 * text (`&zwnj;`, `&nbsp;`, `&#8203;`) decoded, invisible spacer characters
 * that newsletters pad with dropped, and runs of spaces collapsed.
 */
export function cleanSnippet(text: string | null | undefined): string {
	if (!text) return "";
	return text
		.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
			if (code[0] === "#") {
				const value = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
				return Number.isFinite(value) && value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : match;
			}
			return NAMED_ENTITIES[code.toLowerCase()] ?? match;
		})
		.replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u2064\u206a-\u206f\u3164\ufeff\uffa0]/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** Ids of the messages that may carry a "not delivered" mark: rows whose newest message is one we sent, with the rest of their conversation. */
export function sentMessageIds(messages: { id: string; direction: string; threadMessageIds?: string[] }[]): string[] {
	return [...new Set(messages.filter((message) => message.direction === "outbound").flatMap((message) => [message.id, ...(message.threadMessageIds ?? [])]))].sort();
}

/** Small enough for one address and one request (`/api/delivery-failures` takes 200). */
export function chunkIds(ids: string[], size = 100): string[][] {
	return Array.from({ length: Math.ceil(ids.length / size) }, (_, index) => ids.slice(index * size, (index + 1) * size));
}

/** True when any message of the row's conversation was refused by a recipient's server. */
export function isUndelivered(message: { id: string; threadMessageIds?: string[] }, failures: Record<string, unknown>): boolean {
	return [message.id, ...(message.threadMessageIds ?? [])].some((id) => id in failures);
}
