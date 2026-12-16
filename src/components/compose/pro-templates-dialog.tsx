"use client";

import { useMemo, useState } from "react";
import { Check } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Field, Input } from "@/design-system";
import { cn } from "@/lib/utils";
import { defaultBrand, parseStoredBrand, PRO_BRAND_COLORS, PRO_TEMPLATE_IDS, renderProTemplate, type ProBrand, type ProTemplateId } from "./pro-templates-utils";

const BRAND_KEY = "adesign-mail:pro-brand:";

const TEMPLATE_LABEL = {
	classic: "proTemplates.classic",
	band: "proTemplates.band",
	minimal: "proTemplates.minimal",
	announcement: "proTemplates.announcement",
	quote: "proTemplates.quote",
} as const;

/** A scaled-down, sandboxed render of the email, so the choice shows what the recipient sees. */
function Preview({ html, scale, height }: { html: string; scale: number; height: number }) {
	const doc = `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#f1f5f9}</style></head><body>${html}</body></html>`;
	return (
		<div className="overflow-hidden rounded-lg border border-line-subtle bg-surface-muted" style={{ height }}>
			<iframe
				title="preview"
				srcDoc={doc}
				sandbox=""
				tabIndex={-1}
				className="pointer-events-none origin-top-left border-0"
				style={{ width: `${100 / scale}%`, height: height / scale, transform: `scale(${scale})` }}
			/>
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
			<DialogContent className="max-w-3xl gap-0 p-0">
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

	function update<K extends keyof ProBrand>(key: K, value: ProBrand[K]) {
		setBrand((current) => {
			const next = { ...current, [key]: value };
			try {
				localStorage.setItem(storageKey, JSON.stringify(next));
			} catch {
				// Private storage off: the brand lasts until the dialog closes.
			}
			return next;
		});
	}

	// Contact icons come from this installation, so the recipient's mail app can load them.
	const origin = typeof window === "undefined" ? "" : window.location.origin;
	const html = useMemo(() => renderProTemplate(selected, brand, origin), [selected, brand, origin]);

	return (
		<>
				<DialogHeader className="px-5 pt-5 pb-2">
					<DialogTitle className="text-xl">{t("proTemplates.title")}</DialogTitle>
					<DialogDescription>{t("proTemplates.description")}</DialogDescription>
				</DialogHeader>

				<div className="flex gap-3 overflow-x-auto px-5 py-3" role="radiogroup" aria-label={t("proTemplates.design")}>
					{PRO_TEMPLATE_IDS.map((id) => (
						<Button
							key={id}
							variant="ghost"
							role="radio"
							aria-checked={selected === id}
							onClick={() => setSelected(id)}
							className={cn("h-auto w-36 shrink-0 flex-col items-stretch gap-1.5 rounded-xl p-1.5 text-left font-normal", selected === id ? "bg-accent-tint ring-2 ring-accent" : "hover:bg-surface-muted")}
						>
							<Preview html={renderProTemplate(id, brand, origin)} scale={0.22} height={112} />
							<span className={cn("flex items-center gap-1 px-1 text-sm", selected === id ? "font-semibold text-accent" : "text-fg")}>
								{selected === id && <Check className="h-4 w-4" />}{t(TEMPLATE_LABEL[id])}
							</span>
						</Button>
					))}
				</div>

				<div className="grid gap-4 border-t border-line-subtle px-5 py-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
					<div className="space-y-3">
						<h3 className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("proTemplates.brand")}</h3>
						<Field htmlFor="pro-template-person" label={t("proTemplates.person")}>
							<Input id="pro-template-person" value={brand.person} maxLength={120} onChange={(event) => update("person", event.target.value)} />
						</Field>
						<Field htmlFor="pro-template-name" label={t("proTemplates.name")}>
							<Input id="pro-template-name" value={brand.name} maxLength={120} onChange={(event) => update("name", event.target.value)} />
						</Field>
						<Field htmlFor="pro-template-tagline" label={t("proTemplates.tagline")}>
							<Input id="pro-template-tagline" value={brand.tagline} maxLength={160} placeholder={t("proTemplates.taglinePlaceholder")} onChange={(event) => update("tagline", event.target.value)} />
						</Field>
						<div>
							<span className="mb-1.5 block text-sm font-medium text-fg">{t("proTemplates.color")}</span>
							<div role="radiogroup" aria-label={t("proTemplates.color")} className="flex flex-wrap gap-2">
								{PRO_BRAND_COLORS.map((value) => (
									<Button
										key={value}
										variant="ghost"
										role="radio"
										aria-checked={brand.color === value}
										aria-label={value}
										onClick={() => update("color", value)}
										className={cn("flex h-8 w-8 items-center justify-center rounded-full p-0 ring-offset-2 ring-offset-surface", brand.color === value && "ring-2 ring-fg")}
										style={{ backgroundColor: value }}
									>
										{brand.color === value && <Check className="h-4 w-4 text-on-fill" />}
									</Button>
								))}
							</div>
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
								{PRO_BRAND_COLORS.map((value) => (
									<Button
										key={value}
										variant="ghost"
										role="radio"
										aria-checked={brand.color2 === value}
										aria-label={value}
										onClick={() => update("color2", value)}
										className={cn("flex h-8 w-8 items-center justify-center rounded-full p-0 ring-offset-2 ring-offset-surface", brand.color2 === value && "ring-2 ring-fg")}
										style={{ backgroundColor: value }}
									>
										{brand.color2 === value && <Check className="h-4 w-4 text-on-fill" />}
									</Button>
								))}
							</div>
						</div>
						<Field htmlFor="pro-template-logo" label={t("proTemplates.logo")} hint={t("proTemplates.logoHint")}>
							<Input id="pro-template-logo" value={brand.logoUrl} inputMode="url" placeholder="https://…/logo.png" onChange={(event) => update("logoUrl", event.target.value)} />
						</Field>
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
						<Field htmlFor="pro-template-note" label={t("proTemplates.note")}>
							<Input id="pro-template-note" value={brand.note} placeholder={t("proTemplates.notePlaceholder")} onChange={(event) => update("note", event.target.value)} />
						</Field>
					</div>
					<div className="space-y-2">
						<h3 className="text-xs font-semibold tracking-wide text-fg-muted uppercase">{t("proTemplates.preview")}</h3>
						<Preview html={html} scale={0.62} height={520} />
					</div>
				</div>

				<div className="flex gap-2 border-t border-line-subtle px-5 py-3">
					<Button variant="ghost" onClick={onClose} className="flex-1 md:flex-none">{t("proTemplates.cancel")}</Button>
					<Button onClick={() => { onUse(html); onClose(); }} className="flex-1 md:ml-auto md:flex-none">{t("proTemplates.use")}</Button>
				</div>
		</>
	);
}
