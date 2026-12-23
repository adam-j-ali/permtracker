import type { Mark } from "@/lib/compare/trackers";

/**
 * The packed trackers' shapes (src/lib/compare/packEvidence.ts), apart from the tracker data so the client parts
 * that draw the grid (TrackerMatrix) and the evidence list (RivalEvidence) bring none of that data into the browser's
 * code: one digit per mark, in this order.
 */
export const MARK_CODES: readonly Mark[] = ["yes", "partial", "no", "unknown"];

/**
 * A mark's code, then its note, the tracker's own words, the page they're on, and the day it was read in words when
 * that's later than its tracker's (Cell.checkedOn), each optional. A page may stand as its number in a shared list
 * (`shareUrls`), so an address cited by many cells travels once.
 */
export type PackedCell = [mark: number, note?: string | null, quote?: string | null, url?: string | number | null, checked?: string | null];

export interface PackedRival {
  slug: string;
  name: string;
  /** Which list the grid puts its column in (GROUPS' key). */
  group: string;
  /** In ROWS' order. */
  cells: PackedCell[];
}
