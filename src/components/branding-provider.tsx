"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { Branding } from "@/lib/branding/types";
import type { BrandingContextValue } from "./branding-provider-types";
import { DEFAULT_BRANDING, fetchBranding, hasUserLogo } from "./branding-provider-utils";

const BrandingContext = createContext<BrandingContextValue | null>(null);

export function BrandingProvider({ children, initialBranding }: { children: React.ReactNode; initialBranding?: Branding }) {
	const [branding, setBranding] = useState(initialBranding ?? DEFAULT_BRANDING);
	const [iconVersion, setIconVersion] = useState(0);
	// Whether /api/branding/logo has a logo for this user (their client domain's or the installation's).
	const [userLogo, setUserLogo] = useState<boolean | null>(null);

	function applyBranding(nextBranding: Branding) {
		setBranding(nextBranding);
		setIconVersion(Date.now());
		if (document.title === "Mailflare" || document.title === branding.appName) {
			document.title = nextBranding.appName;
		}
	}

	async function refreshBranding() {
		applyBranding(await fetchBranding());
		setUserLogo(await hasUserLogo());
	}

	useEffect(() => {
		let active = true;
		void hasUserLogo().then((found) => { if (active) setUserLogo(found); });
		return () => { active = false; };
	}, []);

	useEffect(() => {
		// The server layout already supplied the branding; refetching it on mount is
		// a second round trip that competes with the rest of the boot.
		if (!initialBranding) void fetchBranding().then(applyBranding);
	}, [initialBranding]);

	return (
		<BrandingContext.Provider value={{
			...branding,
			iconUrl: branding.hasCustomIcon ? `/api/branding/icon?v=${iconVersion}` : "/icon-96.png",
			logoUrl: (userLogo ?? branding.hasCustomLogo) ? `/api/branding/logo?v=${iconVersion}` : null,
			refreshBranding,
		}}>
			{children}
		</BrandingContext.Provider>
	);
}

export function useBranding() {
	return useContext(BrandingContext) ?? {
		...DEFAULT_BRANDING,
		iconUrl: "/icon-96.png",
		logoUrl: null,
		refreshBranding: async () => undefined,
	};
}
