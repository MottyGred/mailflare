"use client";

import { useRef, useState, type RefObject } from "react";

const THRESHOLD = 70;

/** Pull down at the top of a list to refresh it. Touch only; returns handlers for the scroller. */
export function usePullToRefresh(scroller: RefObject<HTMLElement | null>, onRefresh: () => Promise<unknown>) {
	const start = useRef<number | null>(null);
	const [distance, setDistance] = useState(0);
	const busy = useRef(false);

	return {
		distance,
		ready: distance >= THRESHOLD,
		handlers: {
			onTouchStart(event: React.TouchEvent) {
				if (busy.current || (scroller.current?.scrollTop ?? 0) > 0) return;
				start.current = event.touches[0]?.clientY ?? null;
			},
			onTouchMove(event: React.TouchEvent) {
				if (start.current == null) return;
				const delta = (event.touches[0]?.clientY ?? 0) - start.current;
				if (delta <= 0 || (scroller.current?.scrollTop ?? 0) > 0) {
					setDistance(0);
					return;
				}
				setDistance(Math.min(delta, THRESHOLD * 1.5));
			},
			onTouchEnd() {
				const pulled = distance;
				start.current = null;
				setDistance(0);
				if (pulled >= THRESHOLD && !busy.current) {
					busy.current = true;
					void onRefresh().finally(() => { busy.current = false; });
				}
			},
		},
	};
}
