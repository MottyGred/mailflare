export type Branding = {
	appName: string;
	hasCustomIcon: boolean;
	/** A wide logo (wordmark) shown in place of the icon and name in the sidebar and on sign-in. */
	hasCustomLogo?: boolean;
	canCustomizeBranding: boolean;
};
