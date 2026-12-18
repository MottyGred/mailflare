import type { CSSProperties } from "react";
import type { Metadata, Viewport } from "next";
import { Space_Grotesk } from "next/font/google";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { Button } from "@/design-system";
import { ArrowRight, BellRing, CalendarDays, Download, Globe2, Mail, Monitor, ShieldCheck, Smartphone } from "@/components/icons";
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
import { HomeSpotlight } from "./home-spotlight";
import { ANDROID_DOWNLOAD_PATH, CONTACT_HREF, WINDOWS_DOWNLOAD_PATH, SOURCE_CODE_URL, homeSteps, installSteps, marqueeItems } from "./utils";
import "./home.css";

// ADesign display face for headings; self-hosted by next/font, only the weights used.
const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600", "700"], variable: "--font-ad-display", display: "swap" });

export const dynamic = "force-dynamic";

export const viewport: Viewport = { themeColor: "#0a0a0a", colorScheme: "dark" };

export async function generateMetadata(): Promise<Metadata> {
	const branding = await getHomeBranding();
	const t = await getServerTranslator();
	return {
		title: `${branding.appName} · ${t("home.metaTitle")}`,
		description: t("home.metaDescription", { app: branding.appName }),
		openGraph: { title: branding.appName, description: t("home.metaDescription", { app: branding.appName }), type: "website" },
		icons: { icon: branding.hasCustomIcon ? "/api/branding/icon" : "/icon-96.png" },
	};
}

const qrCache = new Map<string, string>();

/** QR code (SVG data URL) that opens the APK download on a phone held up to a desktop screen. */
async function downloadQr(): Promise<string | null> {
	try {
		const requestHeaders = await headers();
		const host = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host");
		if (!host) return null;
		const proto = requestHeaders.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
		const url = `${proto}://${host}${ANDROID_DOWNLOAD_PATH}`;
		const cached = qrCache.get(url);
		if (cached) return cached;
		const svg = await QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
		const dataUrl = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
		if (qrCache.size < 8) qrCache.set(url, dataUrl);
		return dataUrl;
	} catch {
		return null;
	}
}

/** Wraps each word so the headline can blur in word by word; spaces stay real text for wrapping and screen readers. */
function splitWords(text: string, offset: number) {
	return text.split(" ").map((word, index) => (
		<span key={`${word}-${index}`}>
			<span className="ad-word" style={{ "--w": offset + index } as CSSProperties}>{word}</span>{" "}
		</span>
	));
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
	const ticker = [...marqueeItems, ...marqueeItems];

	return (
		<HomeAuthProvider initialUser={initialUser}>
			<div className={`ad-home safe-area ${display.variable}`}>
				<HomeSpotlight />
				<header className="ad-header">
					<div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
						<Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label={t("home.homeLabel", { app })}>
							<img src={iconSrc} height={36} width={36} alt="" className="h-9 w-9 shrink-0 rounded-xl" />
							<span className="ad-display truncate text-lg font-semibold">{app}</span>
						</Link>
						<nav className="hidden items-center gap-7 text-sm md:flex" aria-label={t("home.navLabel")}>
							<a href="#funciones" className="ad-link">{t("home.navFeatures")}</a>
							<a href="#como-funciona" className="ad-link">{t("home.navHow")}</a>
							<a href="#descargar" className="ad-link">{t("home.navDownload")}</a>
						</nav>
						<div className="flex items-center gap-2">
							<HomeHeaderActions />
						</div>
					</div>
				</header>

				<main>
					{/* Hero */}
					<section className="ad-hero">
						<div className="ad-hero-bg" aria-hidden>
							<div className="ad-grid" />
							<div className="ad-glow ad-glow-1" />
							<div className="ad-glow ad-glow-2" />
							<div className="ad-glow ad-glow-3" />
						</div>
						<div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 px-4 pb-20 pt-12 sm:px-6 md:pt-20 lg:grid-cols-2 lg:gap-8 lg:px-8 lg:pb-28">
							<div className="flex flex-col max-lg:items-center max-lg:text-center">
								<span className="ad-pill ad-enter w-fit" style={{ "--d": 0 } as CSSProperties}>
									<span className="ad-pill-dot">{t("home.badgeNew")}</span>
									{t("home.badge")}
								</span>
								<h1 className="ad-display mt-6 max-w-xl text-5xl font-semibold leading-none sm:text-6xl lg:text-7xl">
									{splitWords(t("home.headlineLead"), 0)}
									<span className="ad-gradient-text">{splitWords(t("home.headlineAccent"), t("home.headlineLead").split(" ").length)}</span>
								</h1>
								<p className="ad-muted ad-enter mt-6 max-w-lg text-lg leading-relaxed" style={{ "--d": 2 } as CSSProperties}>
									{t("home.subheadline", { app })}
								</p>
								<div className="ad-enter w-full sm:w-auto" style={{ "--d": 3 } as CSSProperties}>
									<HomeHeroActions downloadHref={ANDROID_DOWNLOAD_PATH} />
								</div>
								<p className="ad-subtle ad-enter mt-5 flex items-center gap-2 text-sm" style={{ "--d": 4 } as CSSProperties}>
									<Smartphone className="h-4 w-4" />
									{t("home.androidNote")}
								</p>
							</div>

							<div className="ad-phone-wrap ad-enter" style={{ "--d": 2 } as CSSProperties}>
								<div className="ad-phone">
									<img
										src="/home/app-bandeja.webp"
										width={540}
										height={1099}
										alt={t("home.phoneAlt", { app })}
										fetchPriority="high"
										decoding="async"
									/>
								</div>
								<div className="ad-toast ad-toast-1" aria-hidden>
									<span className="ad-toast-icon"><Mail className="h-4 w-4" /></span>
									<span>
										<span className="block font-semibold">{t("home.notifyTitle")}</span>
										<span className="ad-muted block">{t("home.notifyBody")}</span>
									</span>
								</div>
								<div className="ad-toast ad-toast-2" aria-hidden>
									<span className="ad-toast-icon"><CalendarDays className="h-4 w-4" /></span>
									<span>
										<span className="block font-semibold">{t("home.toastMeetingTitle")}</span>
										<span className="ad-muted block">{t("home.toastMeetingBody")}</span>
									</span>
								</div>
							</div>
						</div>
					</section>

					{/* Capabilities ticker */}
					<div className="ad-marquee" aria-label={t("home.featuresTitle")}>
						<div className="ad-marquee-track">
							{ticker.map((item, index) => (
								<span key={`${item.labelKey}-${index}`} className="ad-marquee-item" aria-hidden={index >= marqueeItems.length || undefined}>
									<item.icon className="h-4 w-4" />
									{t(item.labelKey)}
								</span>
							))}
						</div>
					</div>

					{/* Features (bento) */}
					<section id="funciones" className="ad-lazy mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
						<div className="ad-reveal mx-auto max-w-2xl text-center">
							<p className="ad-eyebrow">{t("home.featuresEyebrow")}</p>
							<h2 className="ad-display mt-3 text-4xl font-semibold sm:text-5xl">{t("home.featuresTitle")}</h2>
							<p className="ad-muted mt-4 text-lg">{t("home.featuresBody", { app })}</p>
						</div>
						<div className="mt-12 grid gap-4 md:grid-cols-6">
							<article className="ad-card ad-reveal flex flex-col justify-between gap-8 p-7 md:col-span-4">
								<div>
									<span className="ad-card-icon"><Globe2 className="h-5 w-5" /></span>
									<h3 className="ad-display mt-5 text-2xl font-semibold">{t("home.featureDomainTitle")}</h3>
									<p className="ad-muted mt-2 max-w-md leading-relaxed">{t("home.featureDomainBody")}</p>
								</div>
								<div className="ad-address" aria-hidden>
									<span>hola@<b>tuempresa.com</b></span>
									<span>ventas@<b>tuempresa.com</b></span>
									<span>soporte@<b>tuempresa.com</b></span>
									<span>facturas@<b>tuempresa.com</b></span>
								</div>
							</article>
							<article className="ad-card ad-reveal flex flex-col gap-4 p-7 md:col-span-2">
								<span className="ad-card-icon is-violet"><ShieldCheck className="h-5 w-5" /></span>
								<h3 className="ad-display text-2xl font-semibold">{t("home.featureSecurityTitle")}</h3>
								<p className="ad-muted leading-relaxed">{t("home.featureSecurityBody")}</p>
							</article>
							<article className="ad-card ad-reveal flex flex-col gap-4 p-7 md:col-span-2">
								<span className="ad-card-icon is-blue"><BellRing className="h-5 w-5" /></span>
								<h3 className="ad-display text-2xl font-semibold">{t("home.featureMobileTitle")}</h3>
								<p className="ad-muted leading-relaxed">{t("home.featureMobileBody")}</p>
							</article>
							<article className="ad-card ad-reveal flex flex-col justify-between gap-8 p-7 md:col-span-4">
								<div>
									<span className="ad-card-icon"><CalendarDays className="h-5 w-5" /></span>
									<h3 className="ad-display mt-5 text-2xl font-semibold">{t("home.featureSuiteTitle")}</h3>
									<p className="ad-muted mt-2 max-w-md leading-relaxed">{t("home.featureSuiteBody")}</p>
								</div>
								<div className="ad-bars" aria-hidden>
									{[0.5, 0.8, 0.35, 1, 0.65, 0.9, 0.45, 0.75].map((height, index) => (
										<i key={index} style={{ height: `${height * 100}%`, animationDelay: `${index * 0.25}s` }} />
									))}
								</div>
							</article>
						</div>
					</section>

					{/* How it works */}
					<section id="como-funciona" className="ad-lazy mx-auto max-w-6xl scroll-mt-20 px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
						<div className="ad-reveal mx-auto max-w-2xl text-center">
							<p className="ad-eyebrow">{t("home.stepsEyebrow")}</p>
							<h2 className="ad-display mt-3 text-4xl font-semibold sm:text-5xl">{t("home.stepsTitle")}</h2>
						</div>
						<ol className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-6">
							<div className="ad-steps-line max-md:hidden" aria-hidden />
							{homeSteps.map((step, index) => (
								<li key={step.titleKey} className="ad-reveal relative flex flex-col gap-3 max-md:items-center max-md:text-center">
									<span className="ad-step-num">{String(index + 1).padStart(2, "0")}</span>
									<h3 className="ad-display mt-2 text-xl font-semibold">{t(step.titleKey)}</h3>
									<p className="ad-muted max-w-xs leading-relaxed">{t(step.bodyKey, { app })}</p>
								</li>
							))}
						</ol>
					</section>

					{/* Download */}
					<section id="descargar" className="ad-lazy mx-auto max-w-6xl scroll-mt-20 px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
						<div className="ad-download ad-reveal grid items-center gap-10 p-7 sm:p-10 lg:grid-cols-2 lg:p-14">
							<div>
								<img src={iconSrc} width={64} height={64} alt="" loading="lazy" className="h-16 w-16 rounded-2xl" />
								<h2 className="ad-display mt-6 text-4xl font-semibold">{t("home.downloadTitle")}</h2>
								<p className="ad-muted mt-3 max-w-md text-lg leading-relaxed">{t("home.downloadBody", { app })}</p>
								<div className="mt-7 flex flex-wrap gap-3">
									<Button asChild className="ad-btn ad-btn-primary max-sm:w-full">
										<a href={ANDROID_DOWNLOAD_PATH}>
											<Download className="h-5 w-5" />
											{t("home.downloadAndroid")}
										</a>
									</Button>
									<Button asChild className="ad-btn ad-btn-ghost max-sm:w-full">
										<a href={WINDOWS_DOWNLOAD_PATH}>
											<Monitor className="h-5 w-5" />
											{t("home.downloadWindows")}
										</a>
									</Button>
								</div>
								<p className="ad-subtle mt-4 text-sm">{t("home.androidNote")}</p>
							</div>
							<div className="flex flex-col gap-8 sm:flex-row sm:items-center lg:flex-col lg:items-start xl:flex-row xl:items-center">
								{qr && (
									<div className="hidden shrink-0 flex-col items-center gap-3 md:flex">
										<img src={qr} width={148} height={148} alt="" loading="lazy" className="ad-qr h-36 w-36" />
										<span className="ad-subtle text-xs">{t("home.scanToDownload")}</span>
									</div>
								)}
								<ol className="space-y-4">
									{installSteps.map((stepKey, index) => (
										<li key={stepKey} className="flex gap-3 text-sm leading-relaxed">
											<span className="ad-step-num h-7 w-7 shrink-0 text-xs">{index + 1}</span>
											<span className="ad-muted pt-1">{t(stepKey, { app })}</span>
										</li>
									))}
								</ol>
							</div>
						</div>
					</section>

					{/* Contact */}
					<section className="ad-lazy mx-auto max-w-6xl px-4 pb-20 sm:px-6 lg:px-8 lg:pb-28">
						<div className="ad-cta ad-reveal px-6 py-14 text-center sm:px-12 sm:py-20">
							<div className="relative mx-auto flex max-w-2xl flex-col items-center gap-5">
								<h2 className="ad-display text-4xl font-semibold ad-on-brand sm:text-5xl">{t("home.contactTitle")}</h2>
								<p className="ad-on-brand max-w-lg text-lg opacity-90">{t("home.contactBody", { app })}</p>
								<Button asChild className="ad-btn ad-btn-light mt-2">
									<a href={CONTACT_HREF}>
										{t("home.contactCta")}
										<ArrowRight className="h-4 w-4" />
									</a>
								</Button>
							</div>
						</div>
					</section>
				</main>

				<footer className="ad-footer">
					<div className="ad-subtle mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm sm:flex-row sm:px-6 lg:px-8">
						<span className="flex items-center gap-2">
							<img src={iconSrc} height={20} width={20} alt="" loading="lazy" className="h-5 w-5 rounded-md" />
							{t("home.footerBy", { app })}
						</span>
						<div className="flex items-center gap-5">
							<LanguageSelector variant="text" />
							<a href={SOURCE_CODE_URL} className="ad-link" target="_blank" rel="noreferrer">
								{t("home.sourceCode")}
							</a>
						</div>
					</div>
				</footer>
			</div>
		</HomeAuthProvider>
	);
}
