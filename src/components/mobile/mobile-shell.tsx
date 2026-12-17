"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Suspense, useEffect, type ReactNode } from "react";
import { AUTH_SESSION_CHANGED_EVENT } from "@/lib/auth/client";
import { useCurrentUser } from "@/hooks/use-current-user";
import { AuthGuard } from "@/components/auth/auth-guard";
import { AppToaster } from "@/components/app-toaster";
import { ComposeProvider } from "@/components/compose/compose-context";
import { FloatingComposer } from "@/components/compose/floating-composer";
import { CalendarDays, Mail, Search } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { MailboxProvider } from "@/components/mailbox-provider";
import { SettingsModal } from "@/components/settings/settings-modal";
import { SidebarProvider } from "@/components/sidebar-state";
import { cn } from "@/lib/utils";
import { useAppBadgeSync, useLiveMailRefresh, useMobileUnread, warmUpMailView } from "./use-mobile-data";

const TABS = [
	{ href: "/m", match: (path: string) => path === "/m" || path.startsWith("/m/mail"), icon: Mail, label: "mobile.nav.mail" },
	{ href: "/m/search", match: (path: string) => path.startsWith("/m/search"), icon: Search, label: "mobile.nav.search" },
	{ href: "/m/calendar", match: (path: string) => path.startsWith("/m/calendar"), icon: CalendarDays, label: "mobile.nav.calendar" },
] as const;

function BottomNav() {
	const pathname = usePathname();
	const { t } = useLanguage();
	const unread = useMobileUnread();
	// An open conversation has its own reply bar at the bottom.
	if (pathname.startsWith("/m/mail/")) return null;
	return (
		<nav aria-label={t("mobile.nav.label")} className="shrink-0 border-t border-line-subtle bg-surface pb-[env(safe-area-inset-bottom)]">
			<ul className="mx-auto flex max-w-lg items-stretch justify-around px-2">
				{TABS.map((tab) => {
					const active = tab.match(pathname);
					const Icon = tab.icon;
					return (
						<li key={tab.href} className="flex-1">
							<Link
								href={tab.href}
								aria-current={active ? "page" : undefined}
								className="group flex flex-col items-center gap-1 py-2 text-xs font-medium text-fg-muted aria-[current=page]:text-accent"
							>
								<span className={cn("relative flex h-8 w-16 items-center justify-center rounded-full transition-colors duration-200", active ? "bg-accent-selected" : "group-active:bg-surface-muted")}>
									<Icon className="h-5 w-5" />
									{tab.href === "/m" && unread > 0 && (
										<span className="mobile-pop absolute -top-1 right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-xs leading-none font-semibold text-on-fill">
											{unread > 99 ? "99+" : unread}
										</span>
									)}
								</span>
								{t(tab.label)}
							</Link>
						</li>
					);
				})}
			</ul>
		</nav>
	);
}

let shownUserId: string | null = null;

/** The app icon's unread badge follows what is read here, and lists follow new mail as it arrives. */
function BadgeSync() {
	useAppBadgeSync();
	useLiveMailRefresh();
	return null;
}

/** Mailboxes and the first inbox page start loading alongside the sign-in check. */
function WarmUp() {
	const client = useQueryClient();
	useEffect(() => warmUpMailView(client), [client]);
	return null;
}

/** Lists belong to one account: a sign-in, switch or sign-out drops them, even one made on the login page. */
function ForgetOnAccountChange() {
	const client = useQueryClient();
	const user = useCurrentUser();
	useEffect(() => {
		const clear = () => client.clear();
		window.addEventListener(AUTH_SESSION_CHANGED_EVENT, clear);
		return () => window.removeEventListener(AUTH_SESSION_CHANGED_EVENT, clear);
	}, [client]);
	useEffect(() => {
		if (!user?.id) return;
		if (shownUserId && shownUserId !== user.id) client.clear();
		shownUserId = user.id;
	}, [client, user?.id]);
	return null;
}

/**
 * Everything a signed-in mail view needs around its screens: the account and
 * mailbox, the composer, settings opened by ?settings= and notices. The phone
 * view (/m) and the desktop view (/escritorio) both sit in it.
 */
export function MailViewFrame({ children }: { children: ReactNode }) {
	return (
		<>
			<WarmUp />
			<AuthGuard>
				<SidebarProvider mobileOverlay>
					<MailboxProvider>
						<ComposeProvider>
							{children}
							<ForgetOnAccountChange />
							<BadgeSync />
							<FloatingComposer />
							{/* Opened by ?settings=, so settings show over the view instead of leaving it. */}
							<Suspense fallback={null}><SettingsModal hideButton /></Suspense>
							<AppToaster />
						</ComposeProvider>
					</MailboxProvider>
				</SidebarProvider>
			</AuthGuard>
		</>
	);
}

/** The phone view's frame: signed-in only, the screen above and Mail / Search / Calendar below. */
export function MobileShell({ children, className }: { children: ReactNode; className?: string }) {
	return (
		<MailViewFrame>
			<div className={cn("flex h-dvh flex-col overflow-hidden bg-canvas pt-[env(safe-area-inset-top)] text-fg", className)}>
				<main id="main-content" className="flex min-h-0 flex-1 flex-col">{children}</main>
				<BottomNav />
			</div>
		</MailViewFrame>
	);
}
