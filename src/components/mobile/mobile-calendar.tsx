"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button, EmptyState, IconButton, Spinner } from "@/design-system";
import { authFetch } from "@/lib/auth/client";
import { expandToolEvents } from "@/lib/calendar/tool-occurrences";
import { formatUserDate, getUserTimeZone } from "@/lib/time/utils";
import { cn } from "@/lib/utils";
import { dayKey, initialsFor, reviveEventRow, reviveOverrides, shiftDayKey, weekKeys } from "./mobile-utils";

type EventsResponse = { events: Array<Record<string, unknown>>; overrides?: Record<string, Array<{ occurrenceMs: number; startsAt: string; endsAt: string }>> };

function capitalize(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

function noonOf(key: string): Date {
	return new Date(`${key}T12:00:00Z`);
}

/** Calendar tab: a week strip to pick a day and that day's agenda. */
export function MobileCalendar() {
	const { t } = useLanguage();
	const zone = getUserTimeZone();
	const today = dayKey(new Date(), zone);
	const [selected, setSelected] = useState(today);
	const week = useMemo(() => weekKeys(selected), [selected]);
	const touch = useRef<number | null>(null);

	const range = { start: new Date(`${shiftDayKey(week[0], -1)}T00:00:00Z`), end: new Date(`${shiftDayKey(week[6], 2)}T00:00:00Z`) };
	const events = useQuery({
		queryKey: ["mobile-calendar", week[0]],
		queryFn: async () => {
			const response = await authFetch(`/api/calendar/events?start=${range.start.toISOString()}&end=${range.end.toISOString()}`);
			if (!response.ok) throw new Error(`${response.status}`);
			return (await response.json()) as EventsResponse;
		},
		staleTime: 60_000,
		retry: (count, error) => error.message !== "404" && error.message !== "403" && count < 2,
	});

	const byDay = useMemo(() => {
		const map = new Map<string, ReturnType<typeof expandToolEvents>>();
		if (!events.data) return map;
		const rows = events.data.events.map((row) => reviveEventRow(row)) as unknown as Parameters<typeof expandToolEvents>[0];
		for (const occurrence of expandToolEvents(rows, range.start, range.end, 500, reviveOverrides(events.data.overrides))) {
			const key = dayKey(new Date(occurrence.startsAt), zone);
			map.set(key, [...(map.get(key) ?? []), occurrence]);
		}
		return map;
		// The range follows the week, which is in the key.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [events.data, zone]);

	const agenda = byDay.get(selected) ?? [];
	const unavailable = events.isError && (events.error.message === "404" || events.error.message === "403");

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<header className="shrink-0 bg-canvas px-4 pt-3 pb-2">
				<div className="flex items-center gap-2">
					<h1 className="mobile-display min-w-0 flex-1 truncate text-2xl font-semibold text-fg">
						{capitalize(formatUserDate(noonOf(selected), { month: "long", year: "numeric", timeZone: "UTC" }))}
					</h1>
					{selected !== today && <Button variant="outline" size="sm" className="rounded-full" onClick={() => setSelected(today)}>{t("mobile.calendar.today")}</Button>}
					<Button asChild size="icon" className="h-10 w-10 rounded-full">
						<Link href="/calendar" aria-label={t("mobile.calendar.newEvent")}><Plus className="h-5 w-5" /></Link>
					</Button>
				</div>
				<div
					className="mt-3 flex items-center gap-1"
					onTouchStart={(event) => { touch.current = event.touches[0]?.clientX ?? null; }}
					onTouchEnd={(event) => {
						const startX = touch.current;
						touch.current = null;
						const endX = event.changedTouches[0]?.clientX;
						if (startX == null || endX == null || Math.abs(endX - startX) < 50) return;
						setSelected((key) => shiftDayKey(key, endX < startX ? 7 : -7));
					}}
				>
					<IconButton aria-label={t("mobile.calendar.previousWeek")} onClick={() => setSelected((key) => shiftDayKey(key, -7))} className="p-1"><ChevronLeft className="h-4 w-4" /></IconButton>
					<ol key={week[0]} className="mobile-rise grid flex-1 grid-cols-7 gap-1">
						{week.map((key) => {
							const isSelected = key === selected;
							const isToday = key === today;
							const busy = (byDay.get(key)?.length ?? 0) > 0;
							return (
								<li key={key}>
									<Button
										variant="ghost"
										aria-pressed={isSelected}
										aria-current={isToday ? "date" : undefined}
										onClick={() => setSelected(key)}
										className={cn(
											"h-auto w-full flex-col gap-0.5 rounded-2xl px-0 py-2 font-normal transition-colors duration-200",
											isSelected ? "bg-primary text-on-fill hover:bg-primary-hover" : isToday ? "bg-accent-tint text-accent hover:bg-accent-selected" : "text-fg-body hover:bg-surface-muted",
										)}
									>
										<span className="text-xs uppercase opacity-80">{formatUserDate(noonOf(key), { weekday: "narrow", timeZone: "UTC" })}</span>
										<span className="text-base font-semibold">{Number(key.slice(8))}</span>
										<span className={cn("h-1 w-1 rounded-full", busy ? (isSelected ? "bg-on-fill" : "bg-primary") : "bg-transparent")} />
									</Button>
								</li>
							);
						})}
					</ol>
					<IconButton aria-label={t("mobile.calendar.nextWeek")} onClick={() => setSelected((key) => shiftDayKey(key, 7))} className="p-1"><ChevronRight className="h-4 w-4" /></IconButton>
				</div>
			</header>

			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-2 pb-6">
				<h2 className="px-1 pb-2 text-sm font-semibold text-fg-secondary">
					{capitalize(formatUserDate(noonOf(selected), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }))}
				</h2>
				{events.isLoading ? (
					<div className="flex justify-center py-12"><Spinner size="lg" /></div>
				) : unavailable ? (
					<EmptyState className="py-12"><p>{t("mobile.calendar.unavailable")}</p></EmptyState>
				) : events.isError ? (
					<EmptyState className="py-12">
						<p>{t("mobile.loadError")}</p>
						<Button size="sm" className="mt-3" onClick={() => void events.refetch()}>{t("mobile.retry")}</Button>
					</EmptyState>
				) : agenda.length === 0 ? (
					<EmptyState key={selected} className="mobile-rise flex flex-col items-center gap-3 py-14">
						<span className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-tint text-accent"><CalendarDays className="h-7 w-7" /></span>
						<p className="text-sm text-fg-muted">{t("mobile.calendar.empty")}</p>
					</EmptyState>
				) : (
					<ul key={selected} className="space-y-2">
						{agenda.map((event, index) => (
							<li key={event.id} className="mobile-rise" style={{ animationDelay: `${index * 40}ms` }}>
								<Link href="/calendar" className="flex gap-3 overflow-hidden rounded-2xl bg-surface p-3 shadow-sm active:bg-surface-muted">
									<span className="w-1 shrink-0 rounded-full bg-primary" aria-hidden />
									<span className="w-14 shrink-0 text-xs text-fg-muted">
										<span className="block font-semibold text-fg">{formatUserDate(event.startsAt, { hour: "numeric", minute: "2-digit" })}</span>
										{formatUserDate(event.endsAt, { hour: "numeric", minute: "2-digit" })}
									</span>
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm font-semibold text-fg">{event.title}</span>
										{event.location && (
											<span className="mt-0.5 flex items-center gap-1 truncate text-xs text-fg-muted"><MapPin className="h-3.5 w-3.5 shrink-0" />{event.location}</span>
										)}
										{event.attendees.length > 0 && (
											<span className="mt-2 flex -space-x-2">
												{event.attendees.slice(0, 4).map((attendee) => (
													<span key={attendee} className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-accent-selected text-xs font-semibold text-accent">
														{initialsFor(attendee).slice(0, 1)}
													</span>
												))}
												{event.attendees.length > 4 && (
													<span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-surface bg-surface-muted text-xs text-fg-muted">+{event.attendees.length - 4}</span>
												)}
											</span>
										)}
									</span>
								</Link>
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
}
