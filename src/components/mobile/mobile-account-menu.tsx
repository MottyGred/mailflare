"use client";

import { useRouter } from "next/navigation";
import { Check, ExternalLink, Settings } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useSelectedMailbox } from "@/components/mailbox-provider";
import { getAccountInitial, getMailboxAddress, getMailboxName } from "@/components/mailbox-selector-utils";
import {
	DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, IconButton,
} from "@/design-system";
import { CLASSIC_VIEW_KEY } from "./mobile-redirect";

/** The account circle in the header: switch mailbox, open settings or the full web version. */
export function MobileAccountMenu() {
	const { t } = useLanguage();
	const router = useRouter();
	const { mailboxes, selectedMailbox, setSelectedMailbox } = useSelectedMailbox();
	const name = selectedMailbox ? getMailboxName(selectedMailbox) : "";

	function openClassic() {
		try {
			sessionStorage.setItem(CLASSIC_VIEW_KEY, "1");
		} catch {
			// Without storage the app returns here on the next start, which is fine.
		}
		router.push("/inbox");
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<IconButton aria-label={t("mobile.account.menu")} className="p-0">
					<span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-fill">
						{getAccountInitial(name || "A")}
					</span>
				</IconButton>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="w-72">
				<DropdownMenuLabel>{t("mobile.account.switch")}</DropdownMenuLabel>
				{mailboxes.map((mailbox) => (
					<DropdownMenuItem key={mailbox.id} onSelect={() => setSelectedMailbox(mailbox)} icon={mailbox.id === selectedMailbox?.id ? <Check className="h-4 w-4 text-accent" /> : <span className="h-4 w-4" />}>
						<span className="min-w-0">
							<span className="block truncate font-medium">{getMailboxName(mailbox)}</span>
							<span className="block truncate text-xs text-fg-muted">{getMailboxAddress(mailbox)}</span>
						</span>
					</DropdownMenuItem>
				))}
				<DropdownMenuSeparator />
				<DropdownMenuItem onSelect={() => router.push("/settings")} icon={<Settings className="h-4 w-4" />}>{t("mobile.account.settings")}</DropdownMenuItem>
				<DropdownMenuItem onSelect={openClassic} icon={<ExternalLink className="h-4 w-4" />}>{t("mobile.account.fullVersion")}</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
