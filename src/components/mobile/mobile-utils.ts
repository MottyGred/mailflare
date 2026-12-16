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
