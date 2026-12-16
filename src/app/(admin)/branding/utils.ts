import { authFetch } from "@/lib/auth/client";
import type { BrandingFormResponse } from "./types";

export const BRANDING_ICON_ACCEPT = "image/png,image/jpeg,image/webp,image/gif";
export const BRANDING_LOGO_ACCEPT = "image/svg+xml,image/png,image/jpeg,image/webp";

export async function saveBranding(appName: string, icon: File | null, logo: { file: File | null; remove: boolean } = { file: null, remove: false }): Promise<BrandingFormResponse> {
	const form = new FormData();
	form.set("appName", appName);
	if (icon) form.set("icon", icon, icon.name);
	if (logo.file) form.set("logo", logo.file, logo.file.name);
	else if (logo.remove) form.set("removeLogo", "1");
	const response = await authFetch("/api/branding", { method: "PUT", body: form });
	const data = (await response.json()) as BrandingFormResponse;
	if (!response.ok) throw new Error(data.error ?? "Unable to save branding");
	return data;
}
