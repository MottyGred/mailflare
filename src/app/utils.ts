import { AtSign, BellRing, CalendarDays, Globe2, KeyRound, Monitor, ShieldAlert, Smartphone, Users } from "@/components/icons";
import type { TranslationKey } from "@/lib/i18n/types";
import type { HomeAction, HomeStep, MarqueeItem } from "./types";

/** Fixed link to the newest signed Android build (`src/app/descargar/route.ts`). */
export const ANDROID_DOWNLOAD_PATH = "/descargar";
export const WINDOWS_DOWNLOAD_PATH = "/descargar/windows";

/** Where people ask for mail on their own domain. Accounts are created by the admin, not signed up for. */
export const CONTACT_HREF = "mailto:hola@adesign.do?subject=Correo%20MailDesign";

/** AGPL-3.0 section 13: users of the modified program are offered its source. */
export const SOURCE_CODE_URL = "https://github.com/MottyGred/mailflare";

export const marqueeItems: MarqueeItem[] = [
	{ icon: Globe2, labelKey: "home.marqueeDomain" },
	{ icon: AtSign, labelKey: "home.marqueeAliases" },
	{ icon: CalendarDays, labelKey: "home.marqueeCalendar" },
	{ icon: Users, labelKey: "home.marqueeContacts" },
	{ icon: Smartphone, labelKey: "home.marqueeAndroid" },
	{ icon: Monitor, labelKey: "home.marqueeWindows" },
	{ icon: BellRing, labelKey: "home.marqueePush" },
	{ icon: ShieldAlert, labelKey: "home.marqueeSpam" },
	{ icon: KeyRound, labelKey: "home.marquee2fa" },
];

export const homeSteps: HomeStep[] = [
	{ titleKey: "home.step1Title", bodyKey: "home.step1Body" },
	{ titleKey: "home.step2Title", bodyKey: "home.step2Body" },
	{ titleKey: "home.step3Title", bodyKey: "home.step3Body" },
];

export const installSteps: TranslationKey[] = ["home.installStep1", "home.installStep2", "home.installStep3"];

/** Header actions for visitors. There is no public sign-up: accounts are created for each client. */
export function getHomeActions(isLoggedIn: boolean): HomeAction[] {
	if (isLoggedIn) return [{ href: "/", labelKey: "home.dashboard", variant: "default" }];
	return [{ href: "/login", labelKey: "home.logIn", variant: "default" }];
}
