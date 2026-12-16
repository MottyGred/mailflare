"use client";

import Link from "next/link";
import { Button } from "@/design-system";
import { ArrowRight, Download } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useHomeAuth } from "./home-auth";
import type { HomeHeroActionsProps } from "./types";

export function HomeHeroActions({ downloadHref }: HomeHeroActionsProps) {
	const { t } = useLanguage();
	const hasUser = !!useHomeAuth();

	return (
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
		</div>
	);
}
