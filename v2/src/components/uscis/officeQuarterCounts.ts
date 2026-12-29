/** How many counts a quarter holds in `OfficeQuarterCounts`: received, approved, denied, still waiting. */
export const COUNTS_A_QUARTER = 4;

/**
 * An office's employment-based counts, as the list page sends them to its two pickers: name, its page, and four
 * counts a quarter, oldest quarter first; null where USCIS withholds one.
 */
export type OfficeQuarterCounts = [office: string, href: string | null, counts: (number | null)[]];

/** One form two offices can be set side by side on. */
export interface PairForm {
  value: "eb" | "family" | "i130";
  label: string;
  /** What's counted, as the table's caption and the shared title name it. */
  what: string;
  /** Each quarter in words, oldest first. */
  quarters: readonly string[];
  /** One entry an office, in the order of the offices: its counts as `OfficeQuarterCounts` holds them. */
  counts: readonly (number | null)[][];
}
