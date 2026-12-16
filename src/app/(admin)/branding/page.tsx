"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ImagePlus, LockKeyhole, Palette } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { useBranding } from "@/components/branding-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BRANDING_ICON_ACCEPT, BRANDING_LOGO_ACCEPT, saveBranding } from "./utils";
import { DomainLogos } from "./domain-logos";

export default function BrandingPage() {
	const { t } = useLanguage();
	const branding = useBranding();
	const [appName, setAppName] = useState(branding.appName);
	const [icon, setIcon] = useState<File | null>(null);
	const [preview, setPreview] = useState<string | null>(null);
	const [status, setStatus] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);
	const previewRef = useRef<string | null>(null);
	const [logo, setLogo] = useState<File | null>(null);
	const [logoPreview, setLogoPreview] = useState<string | null>(null);
	const [removeLogo, setRemoveLogo] = useState(false);
	const logoInputRef = useRef<HTMLInputElement>(null);
	const logoPreviewRef = useRef<string | null>(null);
	const [syncedAppName, setSyncedAppName] = useState(branding.appName);

	// Reset the field whenever the saved name changes.
	if (syncedAppName !== branding.appName) {
		setSyncedAppName(branding.appName);
		setAppName(branding.appName);
	}

	// Free the preview's object URL when leaving the page.
	useEffect(() => () => {
		if (previewRef.current) URL.revokeObjectURL(previewRef.current);
		if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
	}, []);

	if (!branding.canCustomizeBranding) {
		return (
			<div className="space-y-6">
				<div>
					<h1 className="text-2xl md:text-3xl font-medium text-neutral-900">{t("branding.title")}</h1>
					<p className="mt-2 text-sm text-neutral-500">{t("branding.proOnly")}</p>
				</div>
				<Card className="rounded-3xl border-0 bg-white p-6">
					<CardHeader className="py-0">
						<CardTitle className="flex items-center gap-2"><LockKeyhole className="h-5 w-5" />{t("branding.licenseRequired")}</CardTitle>
						<CardDescription>{t("branding.originalNote")}</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-3 pt-6 sm:flex-row">
						<Button asChild>
							<Link href="/licenses">{t("license.view")}</Link>
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	function pickIcon(file: File | null) {
		setIcon(file);
		setPreviewUrl(file ? URL.createObjectURL(file) : null);
	}

	function pickLogo(file: File | null) {
		setLogo(file);
		setRemoveLogo(false);
		setLogoPreviewUrl(file ? URL.createObjectURL(file) : null);
	}

	function setLogoPreviewUrl(url: string | null) {
		if (logoPreviewRef.current) URL.revokeObjectURL(logoPreviewRef.current);
		logoPreviewRef.current = url;
		setLogoPreview(url);
	}

	function setPreviewUrl(url: string | null) {
		if (previewRef.current) URL.revokeObjectURL(previewRef.current);
		previewRef.current = url;
		setPreview(url);
	}

	async function submit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		setStatus(null);
		try {
			await saveBranding(appName.trim(), icon, { file: logo, remove: removeLogo });
			await branding.refreshBranding();
			setIcon(null);
			// Drop the preview and the file input's value so the same file can be chosen again.
			setPreviewUrl(null);
			if (inputRef.current) inputRef.current.value = "";
			setLogo(null);
			setRemoveLogo(false);
			setLogoPreviewUrl(null);
			if (logoInputRef.current) logoInputRef.current.value = "";
			setStatus(t("branding.updated"));
		} catch (error) {
			setStatus(error instanceof Error ? error.message : t("branding.saveFailed"));
		} finally {
			setSaving(false);
		}
	}

	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-2xl md:text-3xl font-medium text-neutral-900">{t("branding.title")}</h1>
				<p className="mt-2 text-sm text-neutral-500">{t("branding.description")}</p>
			</div>
			<Card className="rounded-3xl border-0 bg-white p-6">
				<CardHeader className="py-0">
					<CardTitle className="flex items-center gap-2"><Palette className="h-5 w-5" />{t("branding.identity")}</CardTitle>
					<CardDescription>{t("branding.faviconNote")}</CardDescription>
				</CardHeader>
				<CardContent className="pt-6">
					<form onSubmit={submit} className="space-y-6">
						<div className="space-y-2">
							<Label htmlFor="appName">{t("branding.appName")}</Label>
							<Input id="appName" value={appName} maxLength={60} onChange={(event) => setAppName(event.target.value)} required />
						</div>
						<div className="space-y-2">
							<Label>{t("branding.appIcon")}</Label>
							<Input ref={inputRef} type="file" accept={BRANDING_ICON_ACCEPT} className="hidden" onChange={(event) => pickIcon(event.target.files?.[0] ?? null)} />
							<Button type="button" variant="outline" onClick={() => inputRef.current?.click()} className="h-auto justify-start gap-4 rounded-2xl border-dashed p-4 text-left">
								<img src={preview ?? branding.iconUrl} alt={t("branding.iconPreview")} className="h-16 w-16 rounded-2xl object-cover" />
								<span className="text-sm text-fg-secondary"><ImagePlus className="mb-1 h-5 w-5" />{t("branding.chooseImage")}<br /><span className="text-xs text-fg-muted">{t("branding.maxSize")}</span></span>
							</Button>
						</div>
						<div className="space-y-2">
							<Label>{t("branding.appLogo")}</Label>
							<p className="text-xs text-fg-muted">{t("branding.logoNote")}</p>
							<Input ref={logoInputRef} type="file" accept={BRANDING_LOGO_ACCEPT} className="hidden" onChange={(event) => pickLogo(event.target.files?.[0] ?? null)} />
							<div className="flex flex-wrap items-center gap-3">
								<Button type="button" variant="outline" onClick={() => logoInputRef.current?.click()} className="h-auto min-h-16 gap-4 rounded-2xl border-dashed p-4">
									{(removeLogo ? null : logoPreview ?? branding.logoUrl) ? <img src={(removeLogo ? null : logoPreview ?? branding.logoUrl) ?? undefined} alt={t("branding.logoPreview")} className="h-10 w-auto max-w-52 object-contain" /> : <ImagePlus className="h-5 w-5" />}
									<span className="text-sm text-fg-secondary">{t("branding.chooseLogo")}</span>
								</Button>
								{(removeLogo ? null : logoPreview ?? branding.logoUrl) && <Button type="button" variant="ghost" size="sm" onClick={() => { setLogo(null); setLogoPreviewUrl(null); setRemoveLogo(true); if (logoInputRef.current) logoInputRef.current.value = ""; }}>{t("branding.removeLogo")}</Button>}
							</div>
						</div>
						{status && <p role="status" className="text-sm text-neutral-600">{status}</p>}
						<Button type="submit" disabled={saving || !appName.trim()}>{saving ? t("common.saving") : t("branding.save")}</Button>
					</form>
				</CardContent>
			</Card>
			<DomainLogos />
		</div>
	);
}
