"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/design-system";
import { ArrowRight, Download, Monitor } from "@/components/icons";
import { useInstallPrompt } from "@/components/desktop/use-install-prompt";
import { useLanguage } from "@/components/language-provider";
import { useHomeAuth } from "./home-auth";
import type { HomeHeroActionsProps } from "./types";

export function HomeHeroActions({ downloadHref }: HomeHeroActionsProps) {
	const { t } = useLanguage();
	const hasUser = !!useHomeAuth();
	const installPrompt = useInstallPrompt();
	const [hint, setHint] = useState(false);

	// Edge and Chrome show their own install window; other browsers get the steps instead.
	async function installDesktop() {
		if (installPrompt.available && (await installPrompt.install())) return;
		if (!installPrompt.available) setHint(true);
	}

	return (
		<>
		<div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
			<Button size="lg" asChild className="rounded-full px-6">
				<Link href={hasUser ? "/inbox" : "/login"}>
					{hasUser ? t("home.openDashboard") : t("home.logIn")}
					<ArrowRight className="h-4 w-4" />
				</Link>
			</Button>
			<Button size="lg" variant="outline" asChild className="rounded-full px-6">
				<a href={downloadHref}>
					<Download className="h-4 w-4" />
					{t("home.downloadAndroid")}
				</a>
			</Button>
			{!installPrompt.installed && (
				<Button size="lg" variant="outline" onClick={() => void installDesktop()} className="rounded-full px-6 max-lg:hidden">
					<Monitor className="h-4 w-4" />
					{t("home.installDesktop")}
				</Button>
			)}
		</div>
		{hint && <p role="status" className="mt-3 max-w-lg text-sm text-fg-secondary max-lg:hidden">{t("home.installDesktopHint")}</p>}
		</>
	);
}
