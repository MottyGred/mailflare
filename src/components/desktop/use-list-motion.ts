import { useLayoutEffect, useRef, type RefObject } from "react";
import { easeStandard, rowMoves } from "./list-motion-utils";

/**
 * When a row leaves the list or new mail arrives, the rows around it glide to their new place
 * instead of jumping, and the new row fades in. Only rows on screen move, only with `transform`
 * and `opacity`, and not at all when the system asks for less motion.
 */
export function useListMotion(scroller: RefObject<HTMLElement | null>, order: string[]): void {
	const before = useRef<Map<string, number> | null>(null);
	const key = order.join(",");

	useLayoutEffect(() => {
		const node = scroller.current;
		if (!node) return;
		const rows = new Map<string, HTMLElement>();
		const tops = new Map<string, number>();
		const offset = node.scrollTop - node.getBoundingClientRect().top;
		for (const row of node.querySelectorAll<HTMLElement>("[data-row]")) {
			rows.set(row.dataset.row!, row);
			tops.set(row.dataset.row!, row.getBoundingClientRect().top + offset);
		}
		const previous = before.current;
		before.current = tops;
		if (!previous?.size || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const view = { top: node.scrollTop, bottom: node.scrollTop + node.clientHeight };
		for (const move of rowMoves(previous, tops, view)) {
			const row = rows.get(move.id);
			if (move.kind === "enter") row?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: easeStandard });
			else row?.animate([{ transform: `translateY(${move.by}px)` }, { transform: "none" }], { duration: 260, easing: easeStandard });
		}
	}, [key, scroller]);
}
