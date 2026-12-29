/** How many counts a quarter holds in `OfficeQuarterCounts`: received, approved, denied, still waiting. */
export const COUNTS_A_QUARTER = 4;

/**
 * An office's employment-based counts, as the list page sends them to its two pickers: name, its page, and four
 * counts a quarter, oldest quarter first; null where USCIS withholds one.
 */
export type OfficeQuarterCounts = [office: string, href: string | null, counts: (number | null)[]];
