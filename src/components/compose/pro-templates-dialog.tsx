"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Field, Input } from "@/design-system";
import { cn } from "@/lib/utils";
import { saveTemplateBrand, syncTemplateBrand } from "./template-brand-sync";
import { defaultBrand, parseStoredBrand, PRO_BRAND_COLORS, PRO_BRAND_KEY, PRO_TEMPLATE_IDS, renderProTemplate, type ProBrand, type ProTemplateId } from "./pro-templates-utils";

const BRAND_KEY = PRO_BRAND_KEY;

const TEMPLATE_LABEL = {
	classic: "proTemplates.classic",
	band: "proTemplates.band",
	minimal: "proTemplates.minimal",
	announcement: "proTemplates.announcement",
	quote: "proTemplates.quote",
} as const;

/** Width the full-width email is laid out at before scaling down to the preview. */
const EMAIL_WIDTH = 640;

function emailDocument(html: string) {
	return `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#ffffff;color:#1e293b}</style></head><body>${html}</body></html>`;
}

/** A small render for the design thumbnails. */
function Thumbnail({ html }: { html: string }) {
	return <FitPreview html={html} className="h-24 md:h-28" interactive={false} />;
}

/**
 * Sandboxed render of the email, scaled to the width it is given (never above
 * 100%), so it fills a narrow phone column and a wide desktop pane alike.
 */
function FitPreview({ html, className, interactive = true }: { html: string; className?: string; interactive?: boolean }) {
	const [box, setBox] = useState({ width: 0, height: 0 });
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => setBox({ width: entry.contentRect.width, height: entry.contentRect.height }));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);
	const scale = box.width ? Math.min(1, box.width / EMAIL_WIDTH) : 0;
	return (
		<div ref={ref} className={cn("relative overflow-hidden rounded-lg border border-line-subtle bg-surface-muted", className)}>
			{scale > 0 && (
				<iframe
					title="preview"
					srcDoc={emailDocument(html)}
					sandbox=""
					tabIndex={interactive ? 0 : -1}
					className={cn("absolute top-0 left-0 origin-top-left border-0", !interactive && "pointer-events-none")}
					style={{ width: box.width / scale, height: box.height / scale, transform: `scale(${scale})` }}
				/>
			)}
		</div>
	);
}

/**
 * Gallery of ready-made professional layouts. The brand (name, colour, logo,
 * contact) is filled once per mailbox and remembered on this device; "Use"
 * hands the finished HTML to the composer, where the body stays editable.
 */
export function ProTemplatesDialog({ open, onOpenChange, mailbox, onUse }: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	mailbox: { id: string; displayName?: string | null; hostname?: string | null; localPart?: string | null } | null;
	onUse: (html: string) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex h-dvh max-h-dvh w-screen max-w-none flex-col overflow-hidden rounded-none p-0 sm:h-[min(860px,calc(100dvh-3rem))] sm:max-h-[calc(100dvh-3rem)] sm:w-[min(1180px,calc(100vw-3rem))] sm:rounded-2xl">
				{/* Mounted on open, so the saved brand is read fresh each time. */}
				<Gallery key={mailbox?.id ?? "none"} mailbox={mailbox} onClose={() => onOpenChange(false)} onUse={onUse} />
			</DialogContent>
		</Dialog>
	);
}

function readBrand(key: string, fallback: ProBrand): ProBrand {
	try {
		return parseStoredBrand(localStorage.getItem(key), fallback);
	} catch {
		return fallback;
	}
}

function Gallery({ mailbox, onClose, onUse }: {
	mailbox: { id: string; displayName?: string | null; hostname?: string | null; localPart?: string | null } | null;
	onClose: () => void;
	onUse: (html: string) => void;
}) {
	const { t } = useLanguage();
	const storageKey = `${BRAND_KEY}${mailbox?.id ?? "none"}`;
	const [brand, setBrand] = useState<ProBrand>(() => readBrand(storageKey, defaultBrand(mailbox)));
	const [selected, setSelected] = useState<ProTemplateId>("classic");
	const [pane, setPane] = useState<"edit" | "preview">("edit");

	const edited = useRef(false);
	const mailboxId = mailbox?.id ?? "";
	const mailboxRef = useRef(mailbox);
	mailboxRef.current = mailbox;

	// The account's brand from the server, so a change made on another device shows here too.
	useEffect(() => {
		if (!mailboxId) return;
		let cancelled = false;
		void syncTemplateBrand(mailboxId).then((stored) => {
			if (!cancelled && stored && !edited.current) setBrand(parseStoredBrand(stored, defaultBrand(mailboxRef.current)));
		});
		return () => { cancelled = true; };
	}, [mailboxId]);

	function update<K extends keyof ProBrand>(key: K, value: ProBrand[K]) {
		edited.current = true;
		setBrand((current) => {
			const next = { ...current, [key]: value };
			if (mailboxId) saveTemplateBrand(mailboxId, next);
			else {
				try {
					localStorage.setItem(storageKey, JSON.stringify(next));
				} catch {
					// Private storage off: the brand lasts until the dialog closes.
				}
			}
			return next;
		});
	}

	// Contact icons come from this installation, so the recipient's mail app can load them.
	const origin = typeof window === "undefined" ? "" : window.location.origin;
	const html = useMemo(() => renderProTemplate(selected, brand, origin), [selected, brand, origin]);

	function swatches(key: "color" | "color2") {
		return PRO_BRAND_COLORS.map((value) => (
			<Button
				key={value}
				variant="ghost"
				role="radio"
				aria-checked={brand[key] === value}
				aria-label={value}
				onClick={() => update(key, value)}
				className={cn("flex h-8 w-8 items-center justify-center rounded-full p-0 ring-offset-2 ring-offset-surface", brand[key] === value && "ring-2 ring-fg")}
				style={{ backgroundColor: value }}
			>
				{brand[key] === value && <Check className="h-4 w-4 text-on-fill" />}
			</Button>
		));
	}

	const sectionTitle = "text-xs font-semibold tracking-wide text-fg-muted uppercase";

	return (
		<>
			<DialogHeader className="mb-0 shrink-0 border-b border-line-subtle px-5 pt-5 pr-12 pb-3">
				<DialogTitle className="text-xl">{t("proTemplates.title")}</DialogTitle>
				<DialogDescription>{t("proTemplates.description")}</DialogDescription>
			</DialogHeader>

			{/* Phones show one pane at a time; from tablets up both sit side by side. */}
			<div className="flex shrink-0 gap-1 border-b border-line-subtle px-5 py-2 md:hidden" role="tablist">
				{(["edit", "preview"] as const).map((value) => (
					<Button
						key={value}
						variant={pane === value ? "secondary" : "ghost"}
						role="tab"
						aria-selected={pane === value}
						onClick={() => setPane(value)}
						className="flex-1"
					>
						{t(value === "edit" ? "proTemplates.edit" : "proTemplates.preview")}
					</Button>
				))}
			</div>

			<div className="flex min-h-0 flex-1">
				<div className={cn("min-h-0 w-full space-y-6 overflow-y-auto px-5 py-4 md:w-96 md:shrink-0 md:border-r md:border-line-subtle lg:w-md", pane !== "edit" && "max-md:hidden")}>
					<section className="space-y-2">
						<h3 className={sectionTitle}>{t("proTemplates.design")}</h3>
						<div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0" role="radiogroup" aria-label={t("proTemplates.design")}>
							{PRO_TEMPLATE_IDS.map((id) => (
								<Button
									key={id}
									variant="ghost"
									role="radio"
									aria-checked={selected === id}
									onClick={() => setSelected(id)}
									className={cn("h-auto w-32 shrink-0 flex-col items-stretch gap-1 rounded-xl p-1.5 text-left font-normal md:w-auto", selected === id ? "bg-accent-tint ring-2 ring-accent" : "hover:bg-surface-muted")}
								>
									<Thumbnail html={renderProTemplate(id, brand, origin)} />
									<span className={cn("flex items-center gap-1 px-1 text-xs", selected === id ? "font-semibold text-accent" : "text-fg")}>
										{selected === id && <Check className="h-3.5 w-3.5 shrink-0" />}<span className="truncate">{t(TEMPLATE_LABEL[id])}</span>
									</span>
								</Button>
							))}
						</div>
					</section>

					<section className="space-y-3">
						<h3 className={sectionTitle}>{t("proTemplates.sectionIdentity")}</h3>
						<div className="grid gap-3 sm:grid-cols-2">
							<Field htmlFor="pro-template-person" label={t("proTemplates.person")}>
								<Input id="pro-template-person" value={brand.person} maxLength={120} onChange={(event) => update("person", event.target.value)} />
							</Field>
							<Field htmlFor="pro-template-name" label={t("proTemplates.name")}>
								<Input id="pro-template-name" value={brand.name} maxLength={120} onChange={(event) => update("name", event.target.value)} />
							</Field>
						</div>
						<Field htmlFor="pro-template-tagline" label={t("proTemplates.tagline")}>
							<Input id="pro-template-tagline" value={brand.tagline} maxLength={160} placeholder={t("proTemplates.taglinePlaceholder")} onChange={(event) => update("tagline", event.target.value)} />
						</Field>
					</section>

					<section className="space-y-3">
						<h3 className={sectionTitle}>{t("proTemplates.sectionColors")}</h3>
						<div>
							<span className="mb-1.5 block text-sm font-medium text-fg">{t("proTemplates.color")}</span>
							<div role="radiogroup" aria-label={t("proTemplates.color")} className="flex flex-wrap gap-2">{swatches("color")}</div>
						</div>
						<div>
							<span className="mb-1.5 block text-sm font-medium text-fg">{t("proTemplates.color2")}</span>
							<div role="radiogroup" aria-label={t("proTemplates.color2")} className="flex flex-wrap gap-2">
								<Button
									variant="outline"
									role="radio"
									aria-checked={brand.color2 === ""}
									onClick={() => update("color2", "")}
									className={cn("h-8 rounded-full px-3 text-xs", brand.color2 === "" && "ring-2 ring-fg ring-offset-2 ring-offset-surface")}
								>
									{t("proTemplates.color2None")}
								</Button>
								{swatches("color2")}
							</div>
						</div>
					</section>

					<section className="space-y-3">
						<h3 className={sectionTitle}>{t("proTemplates.sectionLogos")}</h3>
						<Field htmlFor="pro-template-logo" label={t("proTemplates.logo")} hint={t("proTemplates.logoHint")}>
							<Input id="pro-template-logo" value={brand.logoUrl} inputMode="url" placeholder="https://…/logo.png" onChange={(event) => update("logoUrl", event.target.value)} />
						</Field>
						<Field htmlFor="pro-template-footer-logo" label={t("proTemplates.footerLogo")} hint={t("proTemplates.footerLogoHint")}>
							<Input id="pro-template-footer-logo" value={brand.footerLogoUrl} inputMode="url" placeholder="https://…/logo-pie.png" onChange={(event) => update("footerLogoUrl", event.target.value)} />
						</Field>
					</section>

					<section className="space-y-3">
						<h3 className={sectionTitle}>{t("proTemplates.sectionContact")}</h3>
						<div className="grid gap-3 sm:grid-cols-2">
							<Field htmlFor="pro-template-phone" label={t("proTemplates.phone")}>
								<Input id="pro-template-phone" value={brand.phone} inputMode="tel" onChange={(event) => update("phone", event.target.value)} />
							</Field>
							<Field htmlFor="pro-template-email" label={t("proTemplates.email")}>
								<Input id="pro-template-email" value={brand.email} inputMode="email" onChange={(event) => update("email", event.target.value)} />
							</Field>
							<Field htmlFor="pro-template-website" label={t("proTemplates.website")}>
								<Input id="pro-template-website" value={brand.website} inputMode="url" onChange={(event) => update("website", event.target.value)} />
							</Field>
							<Field htmlFor="pro-template-address" label={t("proTemplates.address")}>
								<Input id="pro-template-address" value={brand.address} onChange={(event) => update("address", event.target.value)} />
							</Field>
						</div>
						<Field htmlFor="pro-template-note" label={t("proTemplates.note")}>
							<Input id="pro-template-note" value={brand.note} placeholder={t("proTemplates.notePlaceholder")} onChange={(event) => update("note", event.target.value)} />
						</Field>
					</section>
				</div>

				<div className={cn("flex min-h-0 min-w-0 flex-1 flex-col gap-2 bg-surface-muted p-4 md:p-5", pane !== "preview" && "max-md:hidden")}>
					<h3 className={cn(sectionTitle, "max-md:sr-only")}>{t("proTemplates.preview")}</h3>
					<FitPreview html={html} className="min-h-0 flex-1 bg-surface" />
				</div>
			</div>

			<div className="flex shrink-0 gap-2 border-t border-line-subtle px-5 py-3">
				<Button variant="ghost" onClick={onClose} className="flex-1 md:flex-none">{t("proTemplates.cancel")}</Button>
				<Button onClick={() => { onUse(html); onClose(); }} className="flex-1 md:ml-auto md:flex-none">{t("proTemplates.use")}</Button>
			</div>
		</>
	);
}
