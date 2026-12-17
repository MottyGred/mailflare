import { BellRing, CalendarDays, Globe2, ShieldCheck } from "@/components/icons";
import type { TranslationKey } from "@/lib/i18n/types";
import type { HomeAction, HomeFeature } from "./types";

/** Fixed link to the newest signed Android build (`src/app/descargar/route.ts`). */
export const ANDROID_DOWNLOAD_PATH = "/descargar";
export const WINDOWS_DOWNLOAD_PATH = "/descargar/windows";

/** Where people ask for mail on their own domain. Accounts are created by the admin, not signed up for. */
export const CONTACT_HREF = "mailto:hola@adesign.do?subject=Correo%20MailDesign";

/** AGPL-3.0 section 13: users of the modified program are offered its source. */
export const SOURCE_CODE_URL = "https://github.com/MottyGred/mailflare";

export const homeFeatures: HomeFeature[] = [
	{ icon: Globe2, titleKey: "home.featureDomainTitle", bodyKey: "home.featureDomainBody" },
	{ icon: CalendarDays, titleKey: "home.featureSuiteTitle", bodyKey: "home.featureSuiteBody" },
	{ icon: BellRing, titleKey: "home.featureMobileTitle", bodyKey: "home.featureMobileBody" },
	{ icon: ShieldCheck, titleKey: "home.featureSecurityTitle", bodyKey: "home.featureSecurityBody" },
];

export const installSteps: TranslationKey[] = ["home.installStep1", "home.installStep2", "home.installStep3"];

/** Header actions for visitors. There is no public sign-up: accounts are created for each client. */
export function getHomeActions(isLoggedIn: boolean): HomeAction[] {
	if (isLoggedIn) return [{ href: "/", labelKey: "home.dashboard", variant: "default" }];
	return [{ href: "/login", labelKey: "home.logIn", variant: "default" }];
}
