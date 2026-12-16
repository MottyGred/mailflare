"use client";

import { useBranding } from "@/components/branding-provider";

// ADesign's credit, shown on sign-in once an installation carries a client's own logo or icon.
export function PoweredBy() {
	const branding = useBranding();
	if (!branding.logoUrl && !branding.hasCustomIcon) return null;
	return (
		<a
			href="https://anthonyad.com/?utm_source=adesign-mail"
			target="_blank"
			rel="noopener"
			aria-label="ADesign Mail"
			className="inline-flex items-center gap-2 text-xs font-medium text-fg-muted hover:text-fg"
		>
			<img src="/icon-48.png" alt="" className="h-4 w-4 rounded" />
			ADesign Mail
		</a>
	);
}
