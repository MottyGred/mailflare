import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Space_Grotesk } from "next/font/google";
import { MailViewFrame } from "@/components/mobile/mobile-shell";

// Same display face as the phone view (.mobile-display), so both read as one app.
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-mobile-display", weight: ["500", "600", "700"] });

export const metadata: Metadata = { title: "MailDesign" };

/** The desktop view the installed MailDesign app opens on a computer: folders, list and conversation side by side. */
export default function DesktopLayout({ children }: { children: ReactNode }) {
	return (
		<MailViewFrame>
			<div className={display.variable}>{children}</div>
		</MailViewFrame>
	);
}
