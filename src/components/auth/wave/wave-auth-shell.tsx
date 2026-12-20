"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useBranding } from "@/components/branding-provider";
import { statusBar } from "@/components/brand-splash";
import { LanguageSelector } from "@/components/language-selector";
import { PoweredBy } from "@/components/auth/powered-by";
import { HERO_LAYERS, LIP_LAYER, waveFromBottom, waveFromTop } from "./wave-utils";
import "./wave-auth.css";

// The phone's status bar matches the top of the hero while the sign-in shows.
const HERO_BAR = "#140a2e";
const APP_BAR = "#ffffff";

export type WaveAuthShellProps = {
	title: string;
	description?: ReactNode;
	children: ReactNode;
	footer?: ReactNode;
	/** On phones the hero folds into a thin band (code step), leaving the screen to the form. */
	collapsed?: boolean;
};

/**
 * MailDesign sign-in: brand ribbons that drift across a dark hero, the title
 * on the hero and the form on white below it (phones) or beside it (wide).
 * Styling and motion live in wave-auth.css; motion stops for reduced motion.
 */
export function WaveAuthShell({ title, description, children, footer, collapsed = false }: WaveAuthShellProps) {
	const branding = useBranding();
	const [iconUrl, setIconUrl] = useState(branding.iconUrl);

	useEffect(() => {
		const bar = statusBar();
		if (!bar) return;
		void bar.setBackgroundColor?.({ color: HERO_BAR }).catch(() => undefined);
		void bar.setStyle?.({ style: "DARK" }).catch(() => undefined);
		return () => {
			void bar.setBackgroundColor?.({ color: APP_BAR }).catch(() => undefined);
			void bar.setStyle?.({ style: "LIGHT" }).catch(() => undefined);
		};
	}, []);

	return (
		<div className="wave-auth">
			<main className="wave-auth-card" data-collapsed={collapsed ? "" : undefined}>
				<section className="wave-auth-hero">
					<svg className="wave-auth-ribbons" viewBox="0 0 720 400" preserveAspectRatio="none" aria-hidden="true">
						{HERO_LAYERS.map((layer, index) => (
							<g key={index} className={`wave-auth-layer wave-auth-layer-${index + 1}`}>
								<path d={waveFromTop(layer)} />
							</g>
						))}
					</svg>
					<div className="wave-auth-brand">
						{branding.logoUrl ? (
							<img src={branding.logoUrl} alt={branding.appName} className="wave-auth-logo" />
						) : (
							<>
								<img
									src={iconUrl}
									onError={() => setIconUrl("/icon-96.png")}
									alt=""
									className="wave-auth-icon"
								/>
								<span className="wave-auth-name">{branding.appName}</span>
							</>
						)}
					</div>
					<div className="wave-auth-heading" key={title}>
						<h1 className="wave-auth-title">{title}</h1>
						{description && <p className="wave-auth-description">{description}</p>}
					</div>
					<svg className="wave-auth-lip" viewBox="0 0 720 400" preserveAspectRatio="none" aria-hidden="true">
						<path d={waveFromBottom(LIP_LAYER)} />
					</svg>
				</section>

				<section className="wave-auth-body">
					<div className="wave-auth-form">{children}</div>
					{footer && <div className="wave-auth-footer">{footer}</div>}
					<div className="wave-auth-meta">
						<LanguageSelector variant="text" />
						<PoweredBy />
					</div>
				</section>
			</main>
		</div>
	);
}
