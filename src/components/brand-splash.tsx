"use client";

import { useEffect, useLayoutEffect } from "react";

type StatusBarPlugin = {
	setBackgroundColor?: (options: { color: string }) => Promise<void>;
	setStyle?: (options: { style: "DARK" | "LIGHT" }) => Promise<void>;
};

export function statusBar(): StatusBarPlugin | null {
	if (typeof window === "undefined") return null;
	const capacitor = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: Record<string, unknown> } }).Capacitor;
	if (!capacitor?.isNativePlatform?.()) return null;
	return (capacitor.Plugins?.StatusBar as StatusBarPlugin | undefined) ?? null;
}

// The phone's status bar takes the intro's colour while it shows, then goes back to the app's white.
const INTRO_BAR = "#c4069f";
const APP_BAR = "#ffffff";

/**
 * The MailDesign app's opening: a full-screen field of brand colours that
 * drift, the envelope drawn in white line and the name rising in. When the
 * mailbox is ready the overlay opens from the centre (globals.css,
 * `.brand-splash`) and uncovers it. Shown only inside the app; the browser
 * keeps the classic splash. Styling lives in globals.css because it is all
 * brand colour and motion.
 */
export function BrandSplash({ leaving }: { leaving: boolean }) {
	// Backup for the guard script in LoadingTransition, when Capacitor's bridge arrives after the page's first script.
	useLayoutEffect(() => {
		if (statusBar() || (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) {
			document.documentElement.setAttribute("data-native-app", "");
		}
	}, []);

	useEffect(() => {
		const bar = statusBar();
		if (!bar) return;
		if (leaving) {
			void bar.setBackgroundColor?.({ color: APP_BAR }).catch(() => undefined);
			void bar.setStyle?.({ style: "LIGHT" }).catch(() => undefined);
		} else {
			void bar.setBackgroundColor?.({ color: INTRO_BAR }).catch(() => undefined);
			void bar.setStyle?.({ style: "DARK" }).catch(() => undefined);
		}
	}, [leaving]);

	return (
		<div aria-hidden="true" className="brand-splash">
			<div className="brand-splash-blob brand-splash-blob-a" />
			<div className="brand-splash-blob brand-splash-blob-b" />
			<div className="brand-splash-blob brand-splash-blob-c" />
			<div className="brand-splash-center">
				<svg viewBox="130 130 252 268" className="brand-splash-mark" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="26">
					<path pathLength={1} className="brand-splash-line brand-splash-line-1" d="M188 262 V176 Q188 146 218 146 H294 Q324 146 324 176 V262" />
					<path pathLength={1} className="brand-splash-line brand-splash-line-2" d="M220 226 Q250 196 292 192" />
					<path pathLength={1} className="brand-splash-line brand-splash-line-3" d="M146 292 V350 Q146 382 178 382 H334 Q366 382 366 350 V262 L256 330 L164 274" />
				</svg>
				<div className="brand-splash-name">
					<span>Mail</span><strong>Design</strong>
				</div>
				<div className="brand-splash-tag">by ADesign</div>
			</div>
			<div className="brand-splash-progress"><span /></div>
		</div>
	);
}
