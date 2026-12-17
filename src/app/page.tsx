import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Button } from "@/design-system";
import { ArrowRight, CheckCircle2, Download, Mail, Monitor, Smartphone } from "@/components/icons";
import { getServerTranslator } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/auth/cookies";
import { getEnv } from "@/lib/cloudflare";
import { getLandingPath } from "@/lib/apps/landing";
import { LanguageSelector } from "@/components/language-selector";
import { CLASSIC_VIEW_COOKIE, serverLandingFor } from "@/components/mobile/mobile-redirect";
import { getHomeBranding } from "./home-server-utils";
import { HomeAuthProvider } from "./home-auth";
import { HomeHeaderActions } from "./home-header-actions";
import { HomeHeroActions } from "./home-hero-actions";
import { ANDROID_DOWNLOAD_PATH, CONTACT_HREF, WINDOWS_DOWNLOAD_PATH, SOURCE_CODE_URL, homeFeatures, installSteps } from "./utils";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
	const branding = await getHomeBranding();
	return {
		title: branding.appName,
		icons: { icon: branding.hasCustomIcon ? "/api/branding/icon" : "/icon-96.png" },
	};
}

/** QR code (SVG data URL) that opens the APK download on a phone held up to a desktop screen. */
async function downloadQr(): Promise<string | null> {
	try {
		const requestHeaders = await headers();
		const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
		if (!host) return null;
		const proto = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
		const svg = await QRCode.toString(`${proto}://${host}${ANDROID_DOWNLOAD_PATH}`, {
			type: "svg",
			margin: 2,
			errorCorrectionLevel: "M",
		});
		return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
	} catch {
		return null;
	}
}

export default async function HomePage() {
	const [branding, t, sessionUser, qr] = await Promise.all([
		getHomeBranding(),
		getServerTranslator(),
		// A session lookup failure must not take down the public landing page.
		getCurrentUser(getEnv()).catch(() => null),
		downloadQr(),
	]);
	// Signed-in users skip the landing page; the inbox restores their last-used mailbox.
	// The MailDesign app goes straight to the phone view, so its opening plays once.
	if (sessionUser && !sessionUser.disabled) {
		const [requestHeaders, requestCookies] = await Promise.all([headers(), cookies()]);
		redirect(serverLandingFor(
			await getLandingPath(getEnv(), sessionUser),
			requestHeaders.get("user-agent"),
			requestCookies.get(CLASSIC_VIEW_COOKIE)?.value,
		));
	}

	// Render the signed-in account from the server response so the header does not
	// wait for hydration and an /api/auth/me round trip before showing it.
	const initialUser = sessionUser
		? {
			id: sessionUser.id,
			email: sessionUser.email,
			name: sessionUser.name,
			role: sessionUser.role,
			hasAvatar: !!sessionUser.avatarKey,
			calendarEnabled: sessionUser.calendarEnabled,
			driveEnabled: sessionUser.driveEnabled,
		}
		: null;
	const iconSrc = branding.hasCustomIcon ? "/api/branding/icon" : "/icon-192.png";
	const app = branding.appName;

	return (
		<HomeAuthProvider initialUser={initialUser}>
			<div className="safe-area min-h-dvh overflow-x-hidden bg-canvas text-fg">
				<header className="sticky top-0 z-10 border-b border-line-subtle bg-canvas/90 backdrop-blur">
					<div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
						<Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label={t("home.homeLabel", { app })}>
							<img src={iconSrc} height={36} width={36} alt="" className="h-9 w-9 shrink-0 rounded-xl" />
							<span className="truncate text-lg font-semibold tracking-tight">{app}</span>
						</Link>
						<div className="flex items-center gap-2">
							<div className="hidden md:block">
								<LanguageSelector variant="text" />
							</div>
							<Button variant="ghost" asChild className="max-sm:hidden">
								<a href={ANDROID_DOWNLOAD_PATH}>
									<Download className="h-4 w-4" />
									{t("home.downloadApp")}
								</a>
							</Button>
							<HomeHeaderActions />
						</div>
					</div>
				</header>

				<main>
					{/* Hero */}
					<section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 pb-16 pt-10 sm:px-6 md:pt-16 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:pb-24">
						<div className="flex flex-col max-lg:items-center max-lg:text-center">
							<span className="mb-5 inline-flex w-fit items-center gap-2 rounded-full bg-accent-tint px-3 py-1.5 text-sm font-medium text-accent-strong">
								<Mail className="h-4 w-4" />
								{t("home.badge")}
							</span>
							<h1 className="max-w-xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl lg:text-6xl">
								{t("home.headline")}
							</h1>
							<p className="mt-5 max-w-lg text-lg leading-relaxed text-fg-secondary">
								{t("home.subheadline", { app })}
							</p>
							<HomeHeroActions downloadHref={ANDROID_DOWNLOAD_PATH} />
							<p className="mt-4 flex items-center gap-2 text-sm text-fg-muted">
								<Smartphone className="h-4 w-4" />
								{t("home.androidNote")}
							</p>
						</div>

						<div className="relative mx-auto w-full max-w-sm lg:max-w-md">
							<div className="absolute inset-6 rounded-full bg-accent-tint blur-3xl" aria-hidden />
							<div className="relative mx-auto w-64 rounded-3xl border-8 border-fg bg-fg shadow-2xl sm:w-72">
								<img
									src="/home/app-bandeja.webp"
									width={540}
									height={1099}
									alt={t("home.phoneAlt", { app })}
									className="block w-full rounded-2xl"
								/>
							</div>
							<div className="absolute -left-2 top-12 hidden items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xl sm:flex lg:-left-10">
								<span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-on-fill">
									<Mail className="h-4 w-4" />
								</span>
								<span className="text-left">
									<span className="block text-sm font-semibold">{t("home.notifyTitle")}</span>
									<span className="block text-xs text-fg-muted">{t("home.notifyBody")}</span>
								</span>
							</div>
						</div>
					</section>

					{/* Features */}
					<section className="border-y border-line-subtle bg-surface">
						<div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
							<h2 className="mx-auto max-w-2xl text-center text-3xl font-semibold tracking-tight">
								{t("home.featuresTitle")}
							</h2>
							<p className="mx-auto mt-3 max-w-xl text-center text-fg-secondary">{t("home.featuresBody", { app })}</p>
							<div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
								{homeFeatures.map((feature) => (
									<div key={feature.titleKey} className="rounded-3xl border border-line-subtle bg-canvas p-6">
										<span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-tint text-accent">
											<feature.icon className="h-5 w-5" />
										</span>
										<h3 className="mt-4 text-base font-semibold">{t(feature.titleKey)}</h3>
										<p className="mt-2 text-sm leading-relaxed text-fg-secondary">{t(feature.bodyKey)}</p>
									</div>
								))}
							</div>
						</div>
					</section>

					{/* Download */}
					<section id="descargar" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
						<div className="grid items-center gap-10 overflow-hidden rounded-3xl bg-fg p-6 text-canvas sm:p-10 lg:grid-cols-2 lg:p-12">
							<div>
								<img src={iconSrc} width={64} height={64} alt="" className="h-16 w-16 rounded-2xl" />
								<h2 className="mt-6 text-3xl font-semibold tracking-tight">{t("home.downloadTitle")}</h2>
								<p className="mt-3 max-w-md leading-relaxed opacity-80">{t("home.downloadBody", { app })}</p>
								<div className="mt-6 flex flex-wrap gap-3">
									<Button size="lg" asChild className="rounded-full px-6 max-sm:w-full">
										<a href={ANDROID_DOWNLOAD_PATH}>
											<Download className="h-5 w-5" />
											{t("home.downloadAndroid")}
										</a>
									</Button>
									<Button size="lg" variant="ghost" asChild className="rounded-full border border-current px-6 text-canvas hover:bg-canvas/10 max-sm:w-full">
										<a href={WINDOWS_DOWNLOAD_PATH}>
											<Monitor className="h-5 w-5" />
											{t("home.downloadWindows")}
										</a>
									</Button>
								</div>
								<p className="mt-3 text-sm opacity-70">{t("home.androidNote")}</p>
							</div>
							<div className="flex flex-col gap-6 sm:flex-row sm:items-center lg:flex-col lg:items-start xl:flex-row xl:items-center">
								{qr && (
									<div className="hidden shrink-0 flex-col items-center gap-2 md:flex">
										<img src={qr} width={148} height={148} alt="" className="h-36 w-36 rounded-2xl" />
										<span className="text-xs opacity-70">{t("home.scanToDownload")}</span>
									</div>
								)}
								<ol className="space-y-3">
									{installSteps.map((stepKey, index) => (
										<li key={stepKey} className="flex gap-3 text-sm leading-relaxed">
											<span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-on-fill">
												{index + 1}
											</span>
											<span className="opacity-90">{t(stepKey, { app })}</span>
										</li>
									))}
								</ol>
							</div>
						</div>
					</section>

					{/* Contact */}
					<section className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8 lg:pb-20">
						<div className="flex flex-col items-center gap-4 rounded-3xl border border-line bg-surface p-8 text-center sm:p-10">
							<CheckCircle2 className="h-8 w-8 text-accent" />
							<h2 className="text-2xl font-semibold tracking-tight">{t("home.contactTitle")}</h2>
							<p className="max-w-lg text-fg-secondary">{t("home.contactBody", { app })}</p>
							<Button size="lg" variant="outline" asChild className="rounded-full px-6">
								<a href={CONTACT_HREF}>
									{t("home.contactCta")}
									<ArrowRight className="h-4 w-4" />
								</a>
							</Button>
						</div>
					</section>
				</main>

				<footer className="border-t border-line-subtle">
					<div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-fg-muted sm:flex-row sm:px-6 lg:px-8">
						<span>{t("home.footerBy", { app })}</span>
						<div className="flex items-center gap-4">
							<div className="md:hidden">
								<LanguageSelector variant="text" />
							</div>
							<a href={SOURCE_CODE_URL} className="hover:text-fg" target="_blank" rel="noreferrer">
								{t("home.sourceCode")}
							</a>
						</div>
					</div>
				</footer>
			</div>
		</HomeAuthProvider>
	);
}
