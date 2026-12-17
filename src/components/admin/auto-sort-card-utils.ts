/** Running totals shown while existing mail is sorted batch by batch. */
export type AutoSortTotals = { scanned: number; spam: number; promotions: number; social: number; notifications: number };

export function emptyAutoSortTotals(): AutoSortTotals {
	return { scanned: 0, spam: 0, promotions: 0, social: 0, notifications: 0 };
}

export function addAutoSortTotals(totals: AutoSortTotals, batch: { scanned: number; spam: number; moved: { promotions: number; social: number; notifications: number } }): AutoSortTotals {
	return {
		scanned: totals.scanned + batch.scanned,
		spam: totals.spam + batch.spam,
		promotions: totals.promotions + batch.moved.promotions,
		social: totals.social + batch.moved.social,
		notifications: totals.notifications + batch.moved.notifications,
	};
}
