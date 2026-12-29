"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ContactAvatar } from "@/components/contacts/contact-avatar";
import { Search, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button, EmptyState, IconButton, Input, Spinner } from "@/design-system";
import { getEmailAddress, normalizeEmailAddress } from "@/lib/email/address";
import { cn } from "@/lib/utils";
import { MobileMessageRow, senderLabel } from "./mobile-message-row";
import { useMobileActions } from "./use-mobile-actions";
import { isUndelivered } from "./mobile-utils";
import { useDeliveryFailures } from "./use-delivery-failures";
import { useMobileMessages } from "./use-mobile-data";

/** Search tab: results as you type, people first (from the matching mail), then conversations. */
export function MobileSearch() {
	const { t } = useLanguage();
	const [text, setText] = useState("");
	const [query, setQuery] = useState("");
	const input = useRef<HTMLInputElement>(null);
	const { toggleStar } = useMobileActions();
	const [now] = useState(() => new Date());

	useEffect(() => {
		const timer = window.setTimeout(() => setQuery(text.trim()), 300);
		return () => window.clearTimeout(timer);
	}, [text]);
	useEffect(() => { input.current?.focus(); }, []);

	const results = useMobileMessages({ view: "search", query }, query.length > 0);
	const failures = useDeliveryFailures(results.messages);
	const people = useMemo(() => {
		const seen = new Map<string, { address: string; name: string; mailboxId: string | null; hasAvatar?: boolean }>();
		for (const message of results.messages) {
			const key = normalizeEmailAddress(message.fromAddr);
			if (!key || seen.has(key)) continue;
			seen.set(key, { address: getEmailAddress(message.fromAddr), name: senderLabel(message), mailboxId: message.mailboxId, hasAvatar: message.fromContactHasAvatar });
			if (seen.size >= 8) break;
		}
		return [...seen.values()];
	}, [results.messages]);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			<header className="shrink-0 bg-canvas px-4 pt-3 pb-3">
				<h1 className="mobile-display mb-3 text-2xl font-semibold text-fg">{t("mobile.nav.search")}</h1>
				<div className="relative">
					<Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-fg-muted" />
					<Input
						ref={input}
						type="text"
						inputMode="search"
						enterKeyHint="search"
						value={text}
						onChange={(event) => setText(event.target.value)}
						onKeyDown={(event) => { if (event.key === "Enter") setQuery(text.trim()); }}
						placeholder={t("mobile.search.placeholder")}
						aria-label={t("mobile.search.placeholder")}
						className="h-12 rounded-full border-line bg-surface pr-12 pl-12 text-base shadow-sm"
					/>
					{text && (
						<IconButton aria-label={t("mobile.search.clear")} onClick={() => { setText(""); setQuery(""); input.current?.focus(); }} className="absolute top-1/2 right-2 -translate-y-1/2">
							<X className="h-4 w-4" />
						</IconButton>
					)}
				</div>
			</header>

			<div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-6">
				{!query ? (
					<EmptyState className="mobile-rise flex flex-col items-center gap-3 py-16">
						<span className="flex h-16 w-16 items-center justify-center rounded-full bg-accent-tint text-accent"><Search className="h-8 w-8" /></span>
						<p className="text-sm text-fg-muted">{t("mobile.search.hint")}</p>
					</EmptyState>
				) : results.isLoading ? (
					<div className="flex justify-center py-12"><Spinner size="lg" /></div>
				) : results.messages.length === 0 ? (
					<EmptyState className="py-12"><p>{t("mobile.search.none", { query })}</p></EmptyState>
				) : (
					<>
						{people.length > 0 && (
							<section aria-label={t("mobile.search.people")} className="pb-2">
								<h2 className="px-4 pt-1 pb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.search.people")}</h2>
								<ul className="flex gap-4 overflow-x-auto px-4 pb-1">
									{people.map((person, index) => (
										<li key={person.address} className="mobile-pop w-16 shrink-0" style={{ animationDelay: `${index * 40}ms` }}>
											<Button variant="ghost" size="icon" onClick={() => setText(person.address)} className="h-auto w-full flex-col gap-1 rounded-xl p-1 text-center font-normal hover:bg-transparent">
												<ContactAvatar mailboxId={person.mailboxId} address={person.address} name={person.name} hasManagedAvatar={person.hasAvatar} className="h-12 w-12 text-base" />
												<span className="w-full truncate text-xs text-fg-body">{person.name}</span>
											</Button>
										</li>
									))}
								</ul>
							</section>
						)}
						<section aria-label={t("mobile.search.mail")}>
							<h2 className="px-4 pt-2 pb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.search.mail")}</h2>
							<ul className={cn("mx-2 divide-y divide-line-subtle overflow-hidden rounded-2xl bg-surface shadow-sm")}>
								{results.messages.map((message, index) => (
									<MobileMessageRow key={message.id} message={message} undelivered={isUndelivered(message, failures)} now={now} index={index} onToggleStar={toggleStar} />
								))}
							</ul>
						</section>
					</>
				)}
			</div>
		</div>
	);
}
