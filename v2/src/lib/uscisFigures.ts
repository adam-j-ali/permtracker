/**
 * The figures in USCIS's DACA, TPS, U, T, VAWA and juvenile (SIJ) reports: their shape, and the two rules a page needs
 * before it draws one. A plain module, so a chart in the browser can use it; the reads are `src/lib/db/uscisFigures.ts`.
 *
 * A withheld count is never a zero. USCIS prints D for a small count it won't publish, H for a cell that would give a
 * D away, and NA where the form didn't ask yet. Such a figure has no `value`, so a sum or a bar has to say what it
 * does about it: `addFigures` for a sum, `figureText` for a label, and no bar at all in a chart.
 */

export type FigureFamily =
  | "daca_active" | "daca_requests" | "tps" | "u_visa" | "t_visa" | "vawa" | "sij" | "sij_timing" | "waivers" | "eb5_receipts";

/**
 * The days a figure covers. A year, its quarters and the year so far sit side by side in these reports, so a sum
 * keeps to one span. `pending` is always a count on the span's last day and is never added across periods.
 */
export type FigureSpan = "month" | "quarter" | "fiscal_year" | "year_to_date" | "cumulative" | "snapshot";

export type WithheldMark = "D" | "H" | "NA";

export interface UscisFigure {
  /** Which of the report's tables it's from ("petitions", "country", "decisions"...). */
  breakdown: string;
  /** Who or what is counted: a country, a form, "principal"; "all" or "Total" for everyone. */
  item: string;
  /** The table's second side where it has one (initial or renewal), otherwise "". */
  item2: string;
  span: FigureSpan;
  /** `2026-09`, `2026Q3` (fiscal), `2025` (fiscal), or a day for a snapshot or a running total. */
  period: string;
  measure: string;
  /** Null when USCIS withheld it; `withheld` says how. */
  value: number | null;
  withheld: WithheldMark | null;
  /** The report this printing is from, the newest that carries the period. */
  report: { fy: number; quarter: number; quarterEnd: string; file: string };
}

/** What a run of figures adds up to. With one withheld the sum is only a floor, and `exact` is false. */
export interface FigureSum {
  atLeast: number;
  exact: boolean;
  withheld: number;
}

/** Adds figures of one measure and one span. Null when there's nothing to add: none given, or every one withheld. */
export function addFigures(figures: readonly Pick<UscisFigure, "value" | "withheld">[]): FigureSum | null {
  const known = figures.filter((f) => f.value !== null);
  if (known.length === 0) return null;
  const withheld = figures.length - known.length;
  return { atLeast: known.reduce((n, f) => n + (f.value ?? 0), 0), exact: withheld === 0, withheld };
}

/** A figure as a reader sees it: the number, or why there isn't one. */
export function figureText(f: Pick<UscisFigure, "value" | "withheld">): string {
  if (f.value !== null) return f.value.toLocaleString("en-US");
  return f.withheld === "NA" ? "Not available" : "Withheld by USCIS";
}

/** The families whose count of petitions received can come out nearly empty the first time it's printed. */
const LATE_RECEIPTS: ReadonlySet<FigureFamily> = new Set(["u_visa", "t_visa", "vawa"]);

/**
 * Whether a count of petitions received is still in its first printing, and so may be far too low.
 *
 * U petitions for April to June 2025 were printed as 137, then as 19,229 one report later. Such a point is left out of a
 * trend, or marked as unfinished; drawn plainly it reads as a collapse. A fiscal year's last quarter is never printed
 * again on its own, so it stays marked: the year's own total is what USCIS corrects.
 */
export function receiptsMayRise(family: FigureFamily, f: Pick<UscisFigure, "measure" | "period" | "report">): boolean {
  if (!LATE_RECEIPTS.has(family) || f.measure !== "received") return false;
  const { fy, quarter } = f.report;
  return f.period === `${fy}Q${quarter}` || f.period === String(fy);
}

/** Periods in time order within one span: every label form sorts as text. */
export function byPeriod(a: Pick<UscisFigure, "period">, b: Pick<UscisFigure, "period">): number {
  return a.period < b.period ? -1 : a.period > b.period ? 1 : 0;
}
