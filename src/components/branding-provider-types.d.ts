import type { Branding } from "@/lib/branding/types";

export type BrandingContextValue = Branding & {
	iconUrl: string;
	/** The installation's wide logo, or null to show the icon and name. */
	logoUrl: string | null;
	refreshBranding(): Promise<void>;
};
