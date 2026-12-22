/**
 * The figures in USCIS's DACA, TPS, U, T, VAWA, juvenile (SIJ), waiver and EB-5 reports: their shape, and the rules a
 * page needs before it draws one. A plain module, so a chart in the browser can use it; the reads are
 * `src/lib/db/uscisFigures.ts`.
 *
 * Two traps are built into the type. A count USCIS withheld has no `value` at all, only its mark and the reason, so code
 * that would draw it as zero doesn't compile. And a count of petitions received that USCIS has printed only once comes
 * back `early`: `trendOf` keeps it, marked, for the page to draw hatched with its caution, and leaves the withheld out.
 */

export type FigureFamily =
  | "daca_active" | "daca_requests" | "tps" | "u_visa" | "t_visa" | "vawa" | "sij" | "sij_timing" | "waivers" | "eb5_receipts";

/**
 * The days a figure covers. A year, its quarters and the year so far sit side by side in these reports, so a sum
 * keeps to one span.
 */
export type FigureSpan = "month" | "quarter" | "fiscal_year" | "year_to_date" | "cumulative" | "snapshot";

export type WithheldMark = "D" | "H" | "NA";

/** Why USCIS printed a mark where a count belongs, for a reader. */
export const WITHHELD_REASON: Readonly<Record<WithheldMark, string>> = {
  D: "USCIS doesn't publish a count this small",
  H: "USCIS holds this count back, because it would give away a smaller one",
  NA: "USCIS has no figure for this period",
};

interface FigureBase {
  /** Which of the report's tables it's from ("petitions", "country", "decisions"...). */
  breakdown: string;
  /** Who or what is counted: a country, a form, "principal"; "all" or "Total" for everyone. */
  item: string;
  /** The table's second side where it has one (initial or renewal, an EB-5 country), otherwise "". */
  item2: string;
  span: FigureSpan;
  /** `2026-09`, `2026Q3` (fiscal), `2025` (fiscal), or a day for a snapshot or a running total. */
  period: string;
  measure: string;
  /** Petitions received that USCIS has printed only once, so the count may be far too low. A trend draws it hatched, with that caution. */
  early: boolean;
  /** The report this printing is from, the newest that carries the period. */
  report: { fy: number; quarter: number; quarterEnd: string; file: string };
}

export interface CountedFigure extends FigureBase {
  kind: "counted";
  value: number;
}
export interface WithheldFigure extends FigureBase {
  kind: "withheld";
  mark: WithheldMark;
  reason: string;
}
export type UscisFigure = CountedFigure | WithheldFigure;

/** The families whose count of petitions received can come out nearly empty the first time it's printed. */
export const LATE_RECEIPT_FAMILIES: readonly FigureFamily[] = ["u_visa", "t_visa", "vawa"];
/** The first fiscal year whose quarters these reports print one by one. */
export const FIRST_QUARTERS_FY = 2024;

/**
 * Whether a count of petitions received has been printed only once, and so may be far too low.
 *
 * U petitions for April to June 2025 were printed as 137, then as 19,229 one report later. A fiscal year's fourth
 * quarter is never printed again (the next report starts a new year), and the year's total isn't corrected for it: U
 * petitions for fiscal year 2025 still read 67,508 a year on, with a fourth quarter of 7,450 inside after two of about
 * 20,000. So a year from FY2024 on, when the quarters begin, stays early with its fourth quarter.
 */
export function isEarly(family: FigureFamily, f: { measure: string; span: string; period: string; fy: number; quarter: number }): boolean {
  if (!LATE_RECEIPT_FAMILIES.includes(family) || f.measure !== "received") return false;
  if (f.span === "quarter") return f.period === `${f.fy}Q${f.quarter}`;
  return Number(f.period) >= FIRST_QUARTERS_FY;
}

/**
 * The points a trend may draw, oldest first. A withheld count is left out, never drawn as low. An early one stays, marked
 * `early`, so the newest period shows with its caution: "may rise: USCIS often prints this too low at first".
 */
export function trendOf(figures: readonly UscisFigure[]): CountedFigure[] {
  return figures.filter((f): f is CountedFigure => f.kind === "counted").sort(byPeriod);
}

/** What a run of figures adds up to. With one withheld the sum is only a floor, and `exact` is false. */
export interface FigureSum {
  atLeast: number;
  exact: boolean;
  withheld: number;
}

/** Counts on one day, not over a period: they're never added across periods. */
const ON_A_DAY: ReadonlySet<string> = new Set(["pending", "active"]);

/**
 * Adds figures of one measure and one span. Null when there's nothing to add: none given, or every one withheld.
 * Throws on figures that don't add: two measures or spans, an average, a total beside its parts, pending counts of two
 * days, or months of evidence requests (a petition sent one in two months counts in both).
 */
export function addFigures(figures: readonly UscisFigure[]): FigureSum | null {
  const [first] = figures;
  if (!first) return null;
  const differs = (key: "measure" | "span" | "period") => figures.some((f) => f[key] !== first[key]);
  const refuse = (why: string): never => {
    throw new Error(`USCIS figures that don't add up: ${why}`);
  };
  if (differs("measure") || differs("span")) refuse("two measures or spans");
  if (/average|median|percentile/.test(first.measure)) refuse(`${first.measure} is never added`);
  if ((ON_A_DAY.has(first.measure) || first.measure === "issued" || first.span === "cumulative") && differs("period")) refuse(`${first.measure} over two periods`);
  for (const side of ["item", "item2"] as const) {
    const whole = figures.filter((f) => f[side] === "Total" || f[side] === "all").length;
    if (whole > 0 && whole < figures.length) refuse("a total beside its parts");
  }
  const known = figures.filter((f) => f.kind === "counted");
  if (known.length === 0) return null;
  const withheld = figures.length - known.length;
  return { atLeast: known.reduce((n, f) => n + f.value, 0), exact: withheld === 0, withheld };
}

/** A figure as a reader sees it: the number, or that USCIS didn't publish one (`reason` says why). */
export function figureText(f: UscisFigure): string {
  if (f.kind === "counted") return f.value.toLocaleString("en-US");
  return f.mark === "NA" ? "Not available" : "Withheld by USCIS";
}

/** Periods in time order within one span: every label form sorts as text. */
export function byPeriod(a: Pick<FigureBase, "period">, b: Pick<FigureBase, "period">): number {
  return a.period < b.period ? -1 : a.period > b.period ? 1 : 0;
}
