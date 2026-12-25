/**
 * EOIR's monthly file holds the fiscal year still running, and a part of a year drawn beside whole ones reads as a
 * fall. So a chart over years stops at the last whole one, and anything later is said in words.
 */
export function throughFy<T>(rows: readonly T[], fyOf: (row: T) => number, fy: number): { whole: T[]; later: T[] } {
  return { whole: rows.filter((r) => fyOf(r) <= fy), later: rows.filter((r) => fyOf(r) > fy) };
}
