"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useBranding } from "@/components/branding-provider";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input } from "@/design-system";
import { authFetch } from "@/lib/auth/client";
import { BRANDING_LOGO_ACCEPT, loadDomainLogoState, saveDomainLogo } from "./utils";

// Client logos: each client domain on this installation can carry its own logo, which its users see
// in place of the installation's.
export function DomainLogos() {
	const { t } = useLanguage();
	const branding = useBranding();
	const [hostnames, setHostnames] = useState<string[]>([]);
	const [withLogo, setWithLogo] = useState<Set<string>>(new Set());
	const [version, setVersion] = useState(0);
	const [busy, setBusy] = useState<string | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);
	const targetRef = useRef<string | null>(null);

	useEffect(() => {
		let active = true;
		void loadDomainLogoState(authFetch).then((state) => {
			if (!active) return;
			setHostnames(state.hostnames);
			setWithLogo(new Set(state.withLogo));
		});
		return () => { active = false; };
	}, []);

	async function apply(hostname: string, file: File | null) {
		setBusy(hostname);
		setStatus(null);
		try {
			setWithLogo(new Set(await saveDomainLogo(hostname, file)));
			setVersion(Date.now());
			await branding.refreshBranding();
			setStatus(t("branding.updated"));
		} catch (error) {
			setStatus(error instanceof Error ? error.message : t("branding.saveFailed"));
		} finally {
			setBusy(null);
		}
	}

	if (hostnames.length === 0) return null;
	return (
		<Card className="rounded-3xl border-0 bg-surface p-6">
			<CardHeader className="py-0">
				<CardTitle>{t("branding.domainLogos")}</CardTitle>
				<CardDescription>{t("branding.domainLogosNote")}</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3 pt-6">
				<Input ref={inputRef} type="file" accept={BRANDING_LOGO_ACCEPT} className="hidden" onChange={(event) => {
					const file = event.target.files?.[0] ?? null;
					const hostname = targetRef.current;
					event.target.value = "";
					if (file && hostname) void apply(hostname, file);
				}} />
				{hostnames.map((hostname) => (
					<div key={hostname} className="flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
						<span className="min-w-40 flex-1 truncate text-sm font-medium text-fg">{hostname}</span>
						{withLogo.has(hostname)
							? <img src={`/api/branding/domain-logos/${encodeURIComponent(hostname)}?v=${version}`} alt={t("branding.logoPreview")} className="h-8 w-auto max-w-40 object-contain" />
							: <ImagePlus className="h-5 w-5 text-fg-muted" />}
						<Button type="button" variant="outline" size="sm" disabled={busy === hostname} onClick={() => { targetRef.current = hostname; inputRef.current?.click(); }}>{t("branding.chooseLogo")}</Button>
						{withLogo.has(hostname) && <Button type="button" variant="ghost" size="sm" disabled={busy === hostname} onClick={() => void apply(hostname, null)}>{t("branding.removeLogo")}</Button>}
					</div>
				))}
				{status && <p role="status" className="text-sm text-fg-secondary">{status}</p>}
			</CardContent>
		</Card>
	);
}
