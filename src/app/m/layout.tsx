import type { ReactNode } from "react";
import { Space_Grotesk } from "next/font/google";
import { MobileShell } from "@/components/mobile/mobile-shell";

// ADesign display face for the phone view's titles (.mobile-display).
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-mobile-display", weight: ["500", "600", "700"] });

/** The phone view the ADesign Mail app opens: Mail, Search and Calendar. */
export default function MobileLayout({ children }: { children: ReactNode }) {
	return <MobileShell className={display.variable}>{children}</MobileShell>;
}
