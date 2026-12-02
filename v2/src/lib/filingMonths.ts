/**
 * Which filing months a record holds whole, for the charts that draw filings by month (FilingMonthBars, the wage
 * request board's period bars). Plain module, so a page's server code and the unit project share the one rule.
 *
 * Months the record holds only a sliver of (the backfill still walking earlier days) are left off the left end rather
 * than drawn as a dip that never happened: the record starts at the first month, among the newest `limit`, that holds
 * a quarter of the busiest of them.
 */

export interface MonthCount {
  /** "2026-06". */
  month: string;
  total: number;
  pending: number;
}

/** The months worth drawing: the newest `limit`, from the first that holds a quarter of the busiest. */
export function chartMonths<M extends MonthCount>(months: readonly M[], limit = 12): M[] {
  const sorted = [...months].sort((a, b) => (a.month < b.month ? -1 : 1)).slice(-limit);
  const max = Math.max(0, ...sorted.map((m) => m.total));
  const first = sorted.findIndex((m) => m.total >= max / 4);
  return first < 0 ? [] : sorted.slice(first);
}
