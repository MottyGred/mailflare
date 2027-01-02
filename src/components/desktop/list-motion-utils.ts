/** The curve of every movement in the desktop view (the same as --ease-desktop in globals.css). */
export const easeStandard = "cubic-bezier(0.2, 0, 0, 1)";

export type RowMove = { id: string; kind: "enter" } | { id: string; kind: "move"; by: number };

/** A longer way than this is another list, not a row making room. */
const MAX_DISTANCE = 400;

/**
 * Which rows on screen should animate between two layouts of the list, given each row's distance
 * from the top of the list. Rows loaded at the end while scrolling just appear, and when nothing
 * of the old list is left (another filter) nothing moves.
 */
export function rowMoves(before: Map<string, number>, after: Map<string, number>, view: { top: number; bottom: number }): RowMove[] {
	let lastKnown = -Infinity;
	for (const [id, top] of after) if (before.has(id)) lastKnown = Math.max(lastKnown, top);
	if (lastKnown === -Infinity) return [];
	const moves: RowMove[] = [];
	for (const [id, top] of after) {
		if (top < view.top - MAX_DISTANCE || top > view.bottom) continue;
		const old = before.get(id);
		if (old === undefined) {
			if (top < lastKnown) moves.push({ id, kind: "enter" });
		} else if (Math.abs(old - top) >= 1 && Math.abs(old - top) <= MAX_DISTANCE) {
			moves.push({ id, kind: "move", by: old - top });
		}
	}
	return moves;
}
