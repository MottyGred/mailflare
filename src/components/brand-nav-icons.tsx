import { forwardRef, useId } from "react";
import type { IconProps } from "./icons-types";
import { BRAND_ICON_GAP, BRAND_ICON_STROKE, BRAND_ICONS, type BrandIconName } from "./brand-nav-icons-utils";

/**
 * Draws one brand icon. Colours come from the `brand-mark` tokens, so the icon ignores `currentColor`.
 * The logo's cut is a mask, not a stroke in the background colour, so it works on any row background.
 */
export const BrandIcon = forwardRef<SVGSVGElement, Omit<IconProps, "name"> & { name: BrandIconName }>(
	({ name, size = 24, style, ...rest }, ref) => {
		// Brand icons have their own stroke and are never filled.
		const { strokeWidth: _s, absoluteStrokeWidth: _a, weight: _w, ...props } = rest;
		void _s; void _a; void _w;
		const maskId = `brand-icon-${useId().replace(/:/g, "")}`;
		const layers: readonly { d: string; tone: "main" | "detail"; cut?: boolean }[] = BRAND_ICONS[name];
		const drawn: React.ReactNode[] = [];
		layers.forEach((layer, index) => {
			const path = (
				<path
					key={index}
					d={layer.d}
					stroke={layer.tone === "main" ? "var(--color-brand-mark)" : "var(--color-brand-mark-2)"}
					strokeWidth={layer.d.endsWith(".01") ? BRAND_ICON_STROKE + 0.6 : BRAND_ICON_STROKE}
				/>
			);
			// A cut layer masks everything drawn before it, then sits on top.
			if (layer.cut && drawn.length) {
				const id = `${maskId}-${index}`;
				const below = drawn.splice(0);
				drawn.push(
					<mask key={`m${index}`} id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
						<rect width="24" height="24" fill="#fff" />
						<path d={layer.d} stroke="#000" strokeWidth={BRAND_ICON_STROKE + BRAND_ICON_GAP} />
					</mask>,
					<g key={`g${index}`} mask={`url(#${id})`}>{below}</g>,
				);
			}
			drawn.push(path);
		});
		return (
			<svg
				ref={ref}
				width={size}
				height={size}
				viewBox="0 0 24 24"
				fill="none"
				strokeLinecap="round"
				strokeLinejoin="round"
				aria-hidden="true"
				style={{ ...style, color: undefined }}
				{...props}
			>
				{drawn}
			</svg>
		);
	},
);
BrandIcon.displayName = "BrandIcon";

function brandIcon(name: BrandIconName) {
	const Icon = forwardRef<SVGSVGElement, IconProps>((props, ref) => <BrandIcon ref={ref} {...props} name={name} />);
	Icon.displayName = `BrandIcon(${name})`;
	return Icon;
}

export const BrandInbox = brandIcon("inbox");
export const BrandStarred = brandIcon("starred");
export const BrandSent = brandIcon("sent");
export const BrandDrafts = brandIcon("drafts");
export const BrandArchived = brandIcon("archived");
export const BrandSpam = brandIcon("spam");
export const BrandTrash = brandIcon("trash");
export const BrandCalendar = brandIcon("calendar");
