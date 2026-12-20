import type { ReactNode } from "react";
import { Space_Grotesk } from "next/font/google";

// ADesign display face for the sign-in titles (wave-auth.css reads --font-ad-display).
const display = Space_Grotesk({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-ad-display", display: "swap" });

export default function AuthLayout({ children }: { children: ReactNode }) {
	return <div className={`contents ${display.variable}`}>{children}</div>;
}
