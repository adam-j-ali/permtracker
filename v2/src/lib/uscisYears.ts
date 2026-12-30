/**
 * USCIS's quarterly counts added up to whole fiscal years (October to September): received, approved, denied, and
 * pending on the year's last day. A year counts only when all four of its quarters are held; one with a quarter
 * missing, or a cell USCIS withheld (it prints D for one to nine cases), is a gap and never a smaller sum or a zero.
 * A form USCIS never splits into approvals and denials (the N-648) keeps its completions as what was decided.
 * The one exception is a form printed in several lines, where a line too small to matter may be left out and is said so.
 * A plain module: the pages and the tests read it; `src/lib/db/uscisQuarterly.ts` reads the rows.
 */

import { formatInt, formatShare } from "@/lib/format";
import { deniedShareOfDecisions } from "@convex/lib/approval";

const COUNTS = ["received", "approved", "denied", "completed", "pending"] as const;
type Count = (typeof COUNTS)[number];

export type QuarterCounts = Record<Count, number | null> & {
  fy: number;
  quarter: number;
  /** The row's title where a form is printed in several lines. */
  line?: string;
};

export type CaseYear = Record<Count, number | null> & {
  fy: number;
  /** The quarters of the year with no copy held. */
  missing: number[];
  /** The denials leave out cases the newer years count (see DENIALS_COUNTED_SINCE), so no share is drawn. */
  narrowDenials?: true;
};

export interface CaseYears {
  /** From the first whole year to the last, the years between them with a quarter missing among them. */
  years: CaseYear[];
  /** The fiscal year in progress: the quarters so far, never drawn beside the whole ones. */
  running: (Record<Count, number | null> & { fy: number; quarters: number }) | null;
  /** A line too small for USCIS to print every cell of was left out of a sum. */
  leftOut: boolean;
  /** The newest quarter held, as "2026-Q3"; empty when none is. */
  asOf: string;
  /** The first fiscal year whose counts aren't comparable with the years before it (COUNT_CHANGED). */
  anewFrom?: number;
}

/**
 * Forms whose own footnotes say a year's counts changed what they count, by the first fiscal year counted the new way.
 * `denials`: only the denials changed, so no share of them is drawn before that year. Otherwise every count did, and no
 * year is compared across it. The I-589's referrals to an immigration judge are denials from the report for FY2020's
 * third quarter; the I-730's counts take in cases decided overseas from FY2026.
 */
export const COUNT_CHANGED: Readonly<Record<string, { fy: number; denials?: true; why: string }>> = {
  "I-589": { fy: 2021, denials: true, why: "USCIS has counted a referral to an immigration judge as a denial only since 2020, so no share of denials is drawn before FY2021" },
  "I-730": { fy: 2026, why: "From FY2026 USCIS's I-730 counts take in cases decided overseas, so earlier years aren't comparable" },
};

/** How many whole years a page needs before it shows the long view. */
export const MIN_WHOLE_YEARS = 3;

/** A line that never printed more than this in a column is small enough to leave out where USCIS withholds its cell. */
const SMALL_LINE = 100;
/** The share of a sum a line left out could at most be, at nine cases a withheld cell. */
const MOST_LEFT_OUT = 0.01;
const WITHHELD_AT_MOST = 9;

/** The four quarters of a fiscal year. */
const ALL_QUARTERS = [1, 2, 3, 4];

export function caseYears(rows: readonly QuarterCounts[], form = ""): CaseYears {
  const changed = COUNT_CHANGED[form];
  const narrowBefore = changed?.denials ? changed.fy : 0;
  const basisFrom = changed && !changed.denials ? { anewFrom: changed.fy } : {};
  const peak = new Map<string, number>();
  for (const r of rows) {
    for (const k of COUNTS) {
      const at = `${r.line ?? ""}|${k}`;
      peak.set(at, Math.max(peak.get(at) ?? 0, r[k] ?? 0));
    }
  }
  const byYear = new Map<number, QuarterCounts[]>();
  for (const r of rows) {
    const list = byYear.get(r.fy);
    if (list) list.push(r);
    else byYear.set(r.fy, [r]);
  }
  let leftOut = false;
  /** One column's sum over a set of rows, null where a withheld cell could matter. */
  const sum = (list: readonly QuarterCounts[], k: Count): number | null => {
    const held = list.filter((r) => r[k] !== null);
    const withheld = list.filter((r) => r[k] === null);
    const total = held.reduce((n, r) => n + r[k]!, 0);
    if (withheld.length === 0) return total;
    // A line stands alone in its quarter: there is nothing else to say the form's figure with.
    const alone = withheld.some((w) => !held.some((h) => h.quarter === w.quarter && h.line !== w.line));
    if (alone || withheld.some((w) => (peak.get(`${w.line ?? ""}|${k}`) ?? 0) > SMALL_LINE)) return null;
    if (withheld.length * WITHHELD_AT_MOST > total * MOST_LEFT_OUT) return null;
    leftOut = true;
    return total;
  };
  const all = [...byYear.keys()].sort((a, b) => a - b).map((fy) => {
    const list = byYear.get(fy)!;
    const quarters = new Set(list.map((r) => r.quarter));
    const missing = ALL_QUARTERS.filter((q) => !quarters.has(q));
    const whole = missing.length === 0;
    return {
      fy,
      missing,
      ...(fy < narrowBefore ? { narrowDenials: true as const } : {}),
      received: whole ? sum(list, "received") : null,
      approved: whole ? sum(list, "approved") : null,
      denied: whole ? sum(list, "denied") : null,
      completed: whole ? sum(list, "completed") : null,
      // A stock, so the year's own last day alone.
      pending: whole ? sum(list.filter((r) => r.quarter === 4), "pending") : null,
    };
  });
  const whole = (y: CaseYear) => y.missing.length === 0;
  const first = all.findIndex(whole);
  const end = all.at(-1);
  const asOf = end ? `${end.fy}-Q${Math.max(...byYear.get(end.fy)!.map((r) => r.quarter))}` : "";
  if (first < 0) return { years: [], running: null, leftOut, asOf, ...basisFrom };
  const lastAt = all.findLastIndex(whole);
  const newest = all[all.length - 1]!;
  let running: CaseYears["running"] = null;
  if (!whole(newest) && newest.fy > all[lastAt]!.fy) {
    const list = byYear.get(newest.fy)!;
    const latest = Math.max(...list.map((r) => r.quarter));
    running = {
      fy: newest.fy,
      quarters: new Set(list.map((r) => r.quarter)).size,
      received: sum(list, "received"),
      approved: sum(list, "approved"),
      denied: sum(list, "denied"),
      completed: sum(list, "completed"),
      pending: sum(list.filter((r) => r.quarter === latest), "pending"),
    };
  }
  // A fiscal year with nothing held at all leaves no row above: named as missing, never skipped over.
  const span: CaseYear[] = [];
  for (let fy = all[first]!.fy; fy <= all[lastAt]!.fy; fy++) {
    span.push(all.find((y) => y.fy === fy) ?? { fy, missing: [...ALL_QUARTERS], received: null, approved: null, denied: null, completed: null, pending: null });
  }
  return { years: span, running, leftOut, asOf, ...basisFrom };
}

export const wholeYears = (y: CaseYears): CaseYear[] => y.years.filter((r) => r.missing.length === 0 && (r.received !== null || r.approved !== null));

export const hasLongView = (y: CaseYears): boolean => wholeYears(y).length >= MIN_WHOLE_YEARS;

/** USCIS counted what it decided and gave no approvals or denials. */
export const notSplit = (y: Pick<CaseYear, "approved" | "denied" | "completed">): boolean => y.approved === null && y.denied === null && y.completed !== null;

/** The form's newest whole year has no approvals and denials apart, so neither do its headings. */
export const decisionsOnly = (y: CaseYears): boolean => {
  const last = wholeYears(y).at(-1);
  return last !== undefined && notSplit(last);
};

/** A count, or that there is none to give; a year's short name. */
export const yearCount = (n: number | null): string => (n === null ? "not counted" : formatInt(n));
export const yearName = (y: { fy: number }): string => `FY${y.fy}`;

/** "FY2015: USCIS's files for October to December, ..." in words a reader can follow. */
export function missingWords(y: CaseYear): string {
  const months = ["October to December", "January to March", "April to June", "July to September"];
  return y.missing.length === 4 ? "no quarter is held" : `no copy of ${y.missing.map((q) => months[q - 1]).join(", ")}`;
}

/** A change this large is worth a sentence; smaller and the figures say it on their own. */
const MOVED = 0.15;

/**
 * One sentence on what changed: the last whole year against the average of the whole years before it, for the first of
 * approvals (or decisions, where USCIS doesn't split them) and cases received that moved by 15% or more. Only years
 * counted the same way are compared. Null where nothing moved that much.
 */
export function yearsSentence(y: CaseYears, forms: string, subject: string): string | null {
  const whole = wholeYears(y);
  const last = whole.at(-1);
  if (!last || whole.length < MIN_WHOLE_YEARS) return null;
  const alone = notSplit(last);
  for (const [did, verb] of [alone ? (["completed", "decided"] as const) : (["approved", "approved"] as const), ["received", "received"] as const]) {
    const anew = y.anewFrom ?? 0;
    const before = whole.slice(0, -1).filter((r) => r[did] !== null && notSplit(r) === alone && r.fy >= anew === last.fy >= anew);
    const now = last[did];
    if (now === null || before.length < 2) continue;
    const mean = before.reduce((n, r) => n + r[did]!, 0) / before.length;
    if (mean <= 0 || Math.abs(now / mean - 1) < MOVED) continue;
    const [from, to] = [before[0]!.fy, before.at(-1)!.fy];
    const span = to - from + 1 === before.length ? `from FY${from} to FY${to}` : `in the ${before.length} whole years between FY${from} and FY${to}`;
    return `${subject[0]!.toUpperCase()}${subject.slice(1)} ${verb} an average of ${formatInt(Math.round(mean))} ${forms} a year ${span}. In FY${last.fy} it ${verb} ${formatShare(Math.abs(now / mean - 1))} ${now > mean ? "more" : "fewer"}.`;
  }
  return null;
}

/** The heading and question a page asks for its yearly figures, in the words people search. */
export const yearsTitle = (form: string, years?: CaseYears): string => (years && decisionsOnly(years) ? `${form} decisions by year` : `${form} approval and denial rate by year`);

/** The last whole year's figures in one answer, for the page's questions; null without a long view. */
export function yearsAnswer(y: CaseYears, forms: string, subject: string): { q: string; a: string } | null {
  const last = wholeYears(y).at(-1);
  if (!hasLongView(y) || !last) return null;
  const year = `In fiscal year ${last.fy} (October ${last.fy - 1} to September ${last.fy}) ${subject}`;
  if (notSplit(last)) {
    return {
      q: `How many ${forms} does ${subject} decide each year?`,
      a: `${year} decided ${formatInt(last.completed!)} ${forms}${last.received === null ? "" : ` and received ${formatInt(last.received)}`}. It doesn't say how many it approved or denied.`,
    };
  }
  if (last.approved === null || last.denied === null) return null;
  const share = deniedShareOfDecisions(last.approved, last.denied);
  if (share === null) return null;
  return {
    q: `How many ${forms} does ${subject} approve and deny each year?`,
    a: `${year} approved ${formatInt(last.approved)} ${forms} and denied ${formatInt(last.denied)}, ${formatShare(share)} of those decided${last.received === null ? "" : `, and received ${formatInt(last.received)}`}.`,
  };
}
