"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, ChevronRight, ExternalLink, LogOut, Settings, ShieldCheck, UserPlus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getAccountInitial, getMailboxAddress, getMailboxName } from "@/components/mailbox-selector-utils";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, IconButton, Spinner } from "@/design-system";
import { clearCurrentUserCache, useCurrentUser } from "@/hooks/use-current-user";
import { fetchBrowserAccounts, switchBrowserAccount, type BrowserAccount } from "@/lib/auth/accounts-client";
import { logoutClientSession } from "@/lib/auth/logout";
import { cn } from "@/lib/utils";
import { rememberClassicView } from "./mobile-redirect";

const MAX_ACCOUNTS = 5;
/** Written out so Tailwind keeps each class: the bottom row holds two to four buttons. */
const gridColumns: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" };

function Initial({ name, size = "md", tone = "soft" }: { name: string; size?: "md" | "lg"; tone?: "soft" | "strong" }) {
	return (
		<span className={cn(
			"flex shrink-0 items-center justify-center rounded-full font-semibold",
			size === "lg" ? "h-12 w-12 text-lg" : "h-10 w-10 text-sm",
			tone === "strong" ? "bg-primary text-on-fill" : "bg-accent-selected text-accent",
		)}>
			{getAccountInitial(name)}
		</span>
	);
}

/**
 * The account circle in the header opens one sheet for everything about
 * accounts: who is signed in, its mailboxes, one tap to another signed-in
 * account, adding one, settings, the full web version (phone view only) and signing out.
 */
export function MobileAccountMenu({ home = "/m", trigger = "circle", fullVersion = true }: {
	/** Where the view starts over after a switch or sign-out, and where settings open over: the phone view by default. */
	home?: string;
	/** Desktop sidebar: the account as a row with name and address instead of a circle. */
	trigger?: "circle" | "row";
	/** Offer the full web version. The desktop view leaves it out: the desktop app has no way back from it. */
	fullVersion?: boolean;
} = {}) {
	const { t } = useLanguage();
	const router = useRouter();
	const client = useQueryClient();
	const user = useCurrentUser();
	const { mailboxes, selectedMailbox, setSelectedMailbox } = useSelectedMailbox();
	const [open, setOpen] = useState(false);
	const [accounts, setAccounts] = useState<BrowserAccount[]>([]);
	const [switching, setSwitching] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const others = accounts.filter((account) => !account.active && account.userId !== user?.id);
	const userName = user?.name || user?.email || (selectedMailbox ? getMailboxName(selectedMailbox) : "");

	// Loaded on start too, so the header can show that other accounts are a tap away.
	useEffect(() => {
		let active = true;
		void fetchBrowserAccounts().then((list) => { if (active) setAccounts(list); });
		return () => { active = false; };
	}, [open]);

	// Another account's mail must not stay on screen after a switch or sign-out.
	function startOver(path: string) {
		setOpen(false);
		clearCurrentUserCache();
		client.clear();
		router.replace(path);
		router.refresh();
	}

	async function switchTo(account: BrowserAccount) {
		setError(null);
		setSwitching(account.userId);
		const failure = await switchBrowserAccount(account.userId);
		setSwitching(null);
		if (failure) {
			setError(t("mobile.accounts.switchFailed"));
			return;
		}
		startOver(home);
	}

	async function signOut() {
		const switched = await logoutClientSession();
		startOver(switched ? home : "/login");
	}

	function go(path: string) {
		setOpen(false);
		router.push(path);
	}

	function openClassic() {
		rememberClassicView();
		go("/inbox");
	}

	return (
		<>
			{trigger === "row" ? (
				<Button variant="ghost" aria-label={t("mobile.accounts.title")} onClick={() => setOpen(true)} className="h-auto w-full justify-start gap-3 rounded-xl px-2 py-2 text-left font-normal hover:bg-surface-muted">
					<span className="relative">
						<Initial name={userName || "A"} tone="strong" />
						{others.length > 0 && (
							<span className="absolute -right-1 -bottom-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-accent-selected px-1 text-xs font-semibold text-accent">+{others.length}</span>
						)}
					</span>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-sm font-semibold text-fg">{userName}</span>
						<span className="block truncate text-xs text-fg-muted">{user?.email}</span>
					</span>
					<ChevronRight className="h-4 w-4 shrink-0 text-fg-muted" />
				</Button>
			) : (
			<IconButton aria-label={t("mobile.accounts.title")} onClick={() => setOpen(true)} className="relative p-0">
				<span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-fill">{getAccountInitial(userName || "A")}</span>
				{others.length > 0 && (
					<span className="absolute -right-1 -bottom-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-canvas bg-accent-selected px-1 text-xs font-semibold text-accent">
						+{others.length}
					</span>
				)}
			</IconButton>
			)}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-md gap-0 p-0">
					<DialogHeader className="px-5 pt-5 pb-3">
						<DialogTitle className="mobile-display text-xl">{t("mobile.accounts.title")}</DialogTitle>
						<DialogDescription className="sr-only">{t("mobile.accounts.limit")}</DialogDescription>
					</DialogHeader>

					<section className="px-5 pb-4">
						<h3 className="pb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.accounts.current")}</h3>
						<div className="flex items-center gap-3 rounded-2xl bg-accent-tint p-3">
							<Initial name={userName || "A"} size="lg" tone="strong" />
							<span className="min-w-0 flex-1">
								<span className="block truncate font-semibold text-fg">{userName}</span>
								<span className="block truncate text-sm text-fg-muted">{user?.email}</span>
							</span>
							<Check className="h-5 w-5 shrink-0 text-accent" />
						</div>
						{mailboxes.length > 1 && (
							<>
								<h3 className="pt-4 pb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.accounts.mailboxes")}</h3>
								<ul className="space-y-1">
									{mailboxes.map((mailbox) => {
										const selected = mailbox.id === selectedMailbox?.id;
										return (
											<li key={mailbox.id}>
												<Button
													variant="ghost"
													aria-pressed={selected}
													onClick={() => { setSelectedMailbox(mailbox); setOpen(false); }}
													className={cn("h-auto w-full justify-start gap-3 rounded-xl px-3 py-2 text-left font-normal", selected ? "bg-surface-muted" : "hover:bg-surface-muted")}
												>
													<span className="min-w-0 flex-1">
														<span className="block truncate text-sm font-medium text-fg">{getMailboxName(mailbox)}</span>
														<span className="block truncate text-xs text-fg-muted">{getMailboxAddress(mailbox)}</span>
													</span>
													{selected && <Check className="h-4 w-4 shrink-0 text-accent" />}
												</Button>
											</li>
										);
									})}
								</ul>
							</>
						)}
					</section>

					<section className="border-t border-line-subtle px-5 py-4">
						{others.length > 0 && (
							<>
								<h3 className="pb-2 text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("mobile.accounts.others")}</h3>
								<ul className="mb-3 space-y-1">
									{others.map((account) => (
										<li key={account.userId}>
											<Button
												variant="ghost"
												disabled={switching !== null}
												onClick={() => void switchTo(account)}
												className="h-auto w-full justify-start gap-3 rounded-xl px-2 py-2 text-left font-normal hover:bg-surface-muted"
											>
												<Initial name={account.name || account.email} />
												<span className="min-w-0 flex-1">
													<span className="block truncate text-sm font-medium text-fg">{account.name || account.email}</span>
													<span className="block truncate text-xs text-fg-muted">{account.email}</span>
												</span>
												{switching === account.userId
													? <span className="flex items-center gap-1 text-xs text-accent"><Spinner size="sm" />{t("mobile.accounts.switching")}</span>
													: <span className="flex items-center text-xs font-semibold text-accent">{t("mobile.accounts.switch")}<ChevronRight className="h-4 w-4" /></span>}
											</Button>
										</li>
									))}
								</ul>
							</>
						)}
						{error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
						{accounts.length < MAX_ACCOUNTS ? (
							<>
								<Button variant="outline" onClick={() => go("/login?add=1")} className="h-12 w-full gap-2 rounded-xl border-dashed border-accent text-accent hover:bg-accent-tint">
									<UserPlus className="h-5 w-5" />{t("mobile.accounts.add")}
								</Button>
								<p className="mt-2 text-center text-xs text-fg-muted">{t("mobile.accounts.addHint")}</p>
							</>
						) : (
							<p className="text-center text-xs text-fg-muted">{t("mobile.accounts.limit")}</p>
						)}
					</section>

					<section className={cn("grid gap-1 border-t border-line-subtle p-2", gridColumns[2 + (user?.role === "admin" ? 1 : 0) + (fullVersion ? 1 : 0)])}>
						<Button variant="ghost" onClick={() => go(`${home}?settings=appearance`)} className="h-auto flex-col gap-1 rounded-xl py-2 text-xs font-normal">
							<Settings className="h-5 w-5" />{t("mobile.account.settings")}
						</Button>
						{user?.role === "admin" && (
							<Button variant="ghost" onClick={() => go("/admin")} className="h-auto flex-col gap-1 rounded-xl py-2 text-xs font-normal whitespace-normal">
								<ShieldCheck className="h-5 w-5" />{t("mobile.account.admin")}
							</Button>
						)}
						{fullVersion && (
							<Button variant="ghost" onClick={openClassic} className="h-auto flex-col gap-1 rounded-xl py-2 text-xs font-normal whitespace-normal">
								<ExternalLink className="h-5 w-5" />{t("mobile.account.fullVersion")}
							</Button>
						)}
						<Button variant="ghost" onClick={() => void signOut()} className="h-auto flex-col gap-1 rounded-xl py-2 text-xs font-normal text-danger">
							<LogOut className="h-5 w-5" />{t("account.signOut")}
						</Button>
					</section>
				</DialogContent>
			</Dialog>
		</>
	);
}
