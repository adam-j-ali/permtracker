import type { Mark } from "@/lib/compare/trackers";

/**
 * The packed evidence list's shapes (src/lib/compare/packEvidence.ts), apart from the tracker data so the client part
 * that draws the list (RivalEvidence) brings none of that data into the browser's code: one digit per mark, in this
 * order.
 */
export const MARK_CODES: readonly Mark[] = ["yes", "partial", "no", "unknown"];

/**
 * A mark's code, then its note, the tracker's own words, the page they're on, and the day it was read in words when
 * that's later than its tracker's (Cell.checkedOn), each optional.
 */
export type PackedCell = [mark: number, note?: string | null, quote?: string | null, url?: string | null, checked?: string | null];

export interface PackedRival {
  slug: string;
  name: string;
  /** In ROWS' order. */
  cells: PackedCell[];
}
