import type { UploadedBrandingIcon } from "./types";

export const MAX_BRANDING_ICON_SIZE = 2 * 1024 * 1024;
export const BRANDING_ICON_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
// SVG is served with a sandboxing CSP and only ever loaded through <img>, where scripts never run.
export const BRANDING_LOGO_TYPES = ["image/svg+xml", "image/png", "image/jpeg", "image/webp"];

export function isBrandingIcon(value: FormDataEntryValue | null): value is UploadedBrandingIcon {
	return value !== null && typeof value !== "string" && typeof value.arrayBuffer === "function";
}
