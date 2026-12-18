"use client";

import { useEffect } from "react";

/**
 * Spotlight cards (in the spirit of React Bits' SpotlightCard): one listener on
 * the page moves a soft glow under the pointer on any `.ad-card`. No library;
 * does nothing on touch screens or with reduced motion.
 */
export function HomeSpotlight() {
	useEffect(() => {
		if (!window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
		function move(event: PointerEvent) {
			const card = (event.target as Element | null)?.closest?.<HTMLElement>(".ad-card");
			if (!card) return;
			const rect = card.getBoundingClientRect();
			card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
			card.style.setProperty("--my", `${event.clientY - rect.top}px`);
		}
		document.addEventListener("pointermove", move, { passive: true });
		return () => document.removeEventListener("pointermove", move);
	}, []);
	return null;
}
