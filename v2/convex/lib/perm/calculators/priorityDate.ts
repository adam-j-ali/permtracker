/**
 * Priority dates against the visa bulletin's employment-based cutoffs.
 *
 * Answers "is my date current, and which way is the line moving?"
 *
 * The second half is the point. Anyone can read this month's cutoff off the
 * State Department's own page, and this project cannot even fetch that page:
 * travel.state.gov refuses automated clients, so the figures here come from
 * the Internet Archive and lag the live bulletin by a month or two. What the
 * archive gives that a single month never does is the SERIES, and a cutoff's
 * direction is the thing people actually need. Measured across the archived
 * run, EB-2 India advanced from January 2013 to July 2014 and then went
 * backwards to September 2013 before becoming unavailable outright.
 *
 * So every figure this returns is labelled with the bulletin it came from, and
 * nothing here claims to be the current month.
 */

// ============================================================================
// TYPES
// ============================================================================

import { daysBetween } from "../../time";
import { shiftMonth, shortDate } from "../../months";
import { isFamilyBased, needsLaborCertification, petitionFormOf, type CaseBasis, type EbCategory } from "../greenCard";

export type CountryKey = "worldwide" | "china" | "india" | "mexico" | "philippines";

export type ChartKind = "finalAction" | "datesForFiling";

/** One bulletin's employment-based charts, as published. */
export interface BulletinMonth {
  /** The bulletin's own month, `YYYY-MM`. Not when it was archived. */
  bulletinMonth: string;
  finalAction: Record<string, Partial<Record<CountryKey, string>>>;
  datesForFiling: Record<string, Partial<Record<CountryKey, string>>>;
}

/**
 * A cutoff cell, which is one of three things and not simply a date.
 *
 * - `date`        a real cutoff; anyone with an earlier priority date is current
 * - `current`     printed `C`; the category is open to everyone
 * - `unavailable` printed `U`; no numbers at all this month, for anyone
 *
 * Treating `U` as "a very old date" would tell someone they are nearly there
 * when the category is in fact shut, which is the worst available answer.
 */
export type Cutoff =
  | { kind: "date"; iso: string }
  | { kind: "current" }
  | { kind: "unavailable" };

/** A bulletin cell as a line prints it. */
export function cutoffLabel(c: Cutoff | null): string {
  if (!c) return "not listed";
  if (c.kind === "current") return "Current";
  if (c.kind === "unavailable") return "Unavailable";
  return shortDate(c.iso) ?? c.iso;
}

export interface PriorityDateInput {
  /** The case's priority date, `YYYY-MM-DD`. */
  priorityDate: string;
  category: string;
  country: CountryKey;
  chart: ChartKind;
  /** Bulletins in any order. The newest is used for the verdict. */
  bulletins: readonly BulletinMonth[];
}

export interface CutoffPoint {
  bulletinMonth: string;
  cutoff: Cutoff;
}

export interface PriorityDateEstimate {
  category: string;
  country: CountryKey;
  chart: ChartKind;
  /** The newest bulletin in the data. Never claimed to be the current month. */
  asOfBulletin: string | null;
  latest: Cutoff | null;
  /** True only when the priority date is earlier than a real cutoff, or C. */
  isCurrent: boolean;
  /** Days between the priority date and the cutoff. Null unless both are dates. */
  daysFromCutoff: number | null;
  /** Oldest first, for plotting. */
  history: CutoffPoint[];
  /**
   * Net movement across the series, in days. Positive means the cutoff
   * advanced. Null when either end is not a real date.
   */
  netMovementDays: number | null;
  /** Months in the series where the cutoff moved backwards. */
  retrogressions: string[];
  caveats: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6,
  JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12,
};

/**
 * Parse a bulletin cell such as `01JAN13`, `C` or `U`.
 *
 * The two-digit year is resolved against a 50-year window. Priority dates run
 * from the late 1990s to the near future, so a cutoff of `98` is 1998 and `13`
 * is 2013; there is no bulletin cutoff far enough out for the boundary to bite.
 */
export function parseCutoff(cell: string | undefined): Cutoff | null {
  if (!cell) return null;
  const value = cell.trim().toUpperCase();
  if (value === "C") return { kind: "current" };
  if (value === "U") return { kind: "unavailable" };

  const m = /^(\d{2})([A-Z]{3})(\d{2})$/.exec(value);
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS[m[2]!];
  if (!month) return null;
  const yy = Number(m[3]);
  const year = yy < 50 ? 2000 + yy : 1900 + yy;
  if (day < 1 || day > 31) return null;
  return {
    kind: "date",
    iso: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
  };
}

/**
 * Compare a priority date against the archived bulletin series.
 *
 * Returns the whole history alongside the verdict, because the verdict alone
 * is the part that goes stale and the history is the part that does not.
 */
export function estimatePriorityDate(input: PriorityDateInput): PriorityDateEstimate {
  if (!DATE_RE.test(input.priorityDate)) {
    throw new Error(
      `priorityDate: expected YYYY-MM-DD, got ${JSON.stringify(input.priorityDate)}`,
    );
  }

  const sorted = [...input.bulletins].sort((a, b) =>
    a.bulletinMonth.localeCompare(b.bulletinMonth),
  );

  const history: CutoffPoint[] = [];
  for (const b of sorted) {
    const cell = b[input.chart]?.[input.category]?.[input.country];
    const cutoff = parseCutoff(cell);
    if (cutoff) history.push({ bulletinMonth: b.bulletinMonth, cutoff });
  }

  const newest = history.length > 0 ? history[history.length - 1]! : null;
  const latest = newest ? newest.cutoff : null;

  let isCurrent = false;
  let daysFromCutoff: number | null = null;
  if (latest?.kind === "current") {
    isCurrent = true;
  } else if (latest?.kind === "date") {
    daysFromCutoff = daysBetween(input.priorityDate, latest.iso);
    // "Earlier than the final action date" (State's own note on every chart): the cutoff is the
    // priority date of the first applicant who couldn't be reached, so that day itself isn't current.
    isCurrent = daysFromCutoff > 0;
  }

  // Net movement and retrogressions, over real dates only. A month that went
  // to U is recorded as a retrogression because the category shut, which is
  // the strongest form of moving backwards.
  const dated = history.filter((h) => h.cutoff.kind === "date");
  const first = dated[0];
  const last = dated[dated.length - 1];
  const netMovementDays =
    first && last && first !== last && first.cutoff.kind === "date" && last.cutoff.kind === "date"
      ? daysBetween(first.cutoff.iso, last.cutoff.iso)
      : null;

  const retrogressions: string[] = [];
  for (let i = 1; i < history.length; i += 1) {
    const prev = history[i - 1]!.cutoff;
    const curr = history[i]!.cutoff;
    if (curr.kind === "unavailable" && prev.kind !== "unavailable") {
      retrogressions.push(history[i]!.bulletinMonth);
    } else if (prev.kind === "date" && curr.kind === "date" && curr.iso < prev.iso) {
      retrogressions.push(history[i]!.bulletinMonth);
    }
  }

  const caveats: string[] = [];
  if (latest?.kind === "unavailable") {
    caveats.push(
      "This category was unavailable in the most recent bulletin held here. No priority date is current while that is the case, however early it is.",
    );
  }
  if (newest) {
    caveats.push(
      `These figures are from the ${newest.bulletinMonth} bulletin, which is the most recent one available here. The State Department publishes a new one every month, and cutoffs can move in either direction.`,
    );
  } else {
    caveats.push(
      "No bulletin in the record publishes a cutoff for this category and country.",
    );
  }
  if (retrogressions.length > 0) {
    caveats.push(
      `The cutoff moved backwards in ${retrogressions.length} of the ${history.length} months recorded here. A date that is current one month can stop being current the next.`,
    );
  }

  return {
    category: input.category,
    country: input.country,
    chart: input.chart,
    asOfBulletin: newest ? newest.bulletinMonth : null,
    latest,
    isCurrent,
    daysFromCutoff,
    history,
    netMovementDays,
    retrogressions,
    caveats,
  };
}

// ============================================================================
// A LINE'S PACE
// ============================================================================

export interface PaceBasis {
  latest: Cutoff;
  movedDays: number | null;
  spanMonths: number | null;
  retrogressions: readonly string[];
}

/** The longest wait a pace is read as a month: a hundred years. */
const LONGEST_REACH_MONTHS = 1200;

/**
 * Months until a cutoff moving at the measured pace reaches `priorityDate`.
 * Withheld (null) when the category is current or shut, or when it did not
 * advance over the window: a pace of zero is not a wait of infinity, it is a
 * queue that is not moving, and the page says that in words instead. The same
 * past a hundred years (LONGEST_REACH_MONTHS): a cutoff that crept a day or two
 * over the window gives a month in the year 9965, which dates nothing.
 */
export function monthsToReach(
  cell: PaceBasis,
  priorityDate: string,
): { months: number; gapDays: number; basis: { movedDays: number; spanMonths: number; retrogressions: number } } | null {
  if (cell.latest.kind !== "date") return null;
  if (cell.movedDays === null || cell.spanMonths === null || cell.movedDays <= 0 || cell.spanMonths <= 0) return null;
  const gapDays = daysBetween(cell.latest.iso, priorityDate);
  const perMonth = cell.movedDays / cell.spanMonths;
  const months = gapDays <= 0 ? 0 : Math.round((gapDays / perMonth) * 10) / 10;
  if (months > LONGEST_REACH_MONTHS) return null;
  return { months, gapDays: Math.max(gapDays, 0), basis: { movedDays: cell.movedDays, spanMonths: cell.spanMonths, retrogressions: cell.retrogressions.length } };
}

export type WhenCurrent =
  | { kind: "now" }
  | { kind: "shut" }
  | { kind: "stalled" }
  | { kind: "month"; month: string; months: number };

/**
 * The bulletin month a priority date should come current in, at the line's past pace (`monthsToReach`): the newest
 * bulletin's month plus those months, rounded up, and never sooner than the next bulletin, since a date is current
 * only when it is EARLIER than the cutoff. "now" when the chart is current or the date is already earlier than the
 * cutoff; "shut" when the chart shows no numbers this month; "stalled" when the cutoff didn't move enough over the window, so
 * no pace exists to give a month (a page says that in words). One chart at a time: the dates for filing chart says
 * when an I-485 can be filed (in the months USCIS accepts that chart), the final action chart when it can be approved.
 */
export function whenCurrent(cell: PaceBasis, priorityDate: string, bulletinMonth: string): WhenCurrent {
  if (cell.latest.kind === "current") return { kind: "now" };
  if (cell.latest.kind === "unavailable") return { kind: "shut" };
  if (priorityDate < cell.latest.iso) return { kind: "now" };
  const reach = monthsToReach(cell, priorityDate);
  if (!reach) return { kind: "stalled" };
  return { kind: "month", month: shiftMonth(bulletinMonth, Math.max(1, Math.ceil(reach.months))), months: reach.months };
}

/**
 * Each line's pace from the bulletin board's cells, keyed by `keyOf` (null skips a
 * cell). Copies only the four fields the pace needs, so a page hands its client
 * component a small map rather than every cell's month-by-month history.
 */
export function paceByLine<C extends PaceBasis>(cells: readonly C[], keyOf: (cell: C) => string | null): Record<string, PaceBasis> {
  const out: Record<string, PaceBasis> = {};
  for (const c of cells) {
    const key = keyOf(c);
    if (key) out[key] = { latest: c.latest, movedDays: c.movedDays, spanMonths: c.spanMonths, retrogressions: c.retrogressions };
  }
  return out;
}


/**
 * A case's priority date, by 8 CFR 204.5(d) (read from eCFR Dec 7 2026, current to Dec 3 2026): "The priority date of
 * any petition filed for classification under section 203(b) of the Act which is accompanied by an individual labor
 * certification from the Department of Labor shall be the date the labor certification application was accepted for
 * processing by any office of the Department of Labor. The priority date of any petition filed for a classification
 * under section 203(b) of the Act which does not require a labor certification from the Department of Labor shall be
 * the date the completed, signed petition (including all initial evidence and the correct fee) is properly filed with
 * USCIS." So with a labor certification, the ETA 9089's filing day; without one (every category
 * needsLaborCertification calls free of it, in greenCard.ts), the petition's filing day, which the case holds as the
 * I-140's. A case with only the older I-140 category reads it as before: EB-1 and EB-2 by national interest waiver
 * need none. A family-based case's is the I-130's filing day, by 8 CFR 204.1(b) (read from eCFR, Nov 29 2026): "The
 * filing date of a petition is the date it is properly filed and received by USCIS. That date will constitute the
 * priority date." Null until that day is on the case.
 *
 * A priority date kept from an earlier approved I-140 (`retainedPriorityDate`), by 8 CFR 204.5(e)(1) (eCFR, read Dec 14
 * 2026): "A petition approved on behalf of an alien under sections 203(b)(1), (2), or (3) of the Act accords the alien
 * the priority date of the approved petition for any subsequently filed petition for any classification under section
 * 203(b)(1), (2), or (3) of the Act for which the alien may qualify. In the event that the alien is the beneficiary of
 * multiple approved petitions [...] the alien shall be entitled to the earliest priority date." So it counts for EB-1,
 * EB-2 and EB-3 only, and only when it's earlier than the case's own. Whether a revocation for cause took it away
 * (204.5(e)(2)) is a finding the person makes by entering it, never arithmetic.
 */
export function casePriorityDate(c: {
  caseBasis?: CaseBasis | null;
  ebCategory?: EbCategory | null;
  i130FilingDate?: string | null;
  i140Category?: string | null;
  eta9089FilingDate?: string | null;
  i140FilingDate?: string | null;
  retainedPriorityDate?: string | null;
  /** A derivative's (convex/lib/derivative.ts): its main case's date, put on it when it's read. */
  derivative?: boolean | null;
  mainPriorityDate?: string | null;
}): { date: string; from: PriorityDateSource } | null {
  if (c.derivative === true) return c.mainPriorityDate && ISO_DAY.test(c.mainPriorityDate) ? { date: c.mainPriorityDate, from: "main" } : null;
  if (isFamilyBased(c)) return c.i130FilingDate ? { date: c.i130FilingDate, from: "i130" } : null;
  const own = ownPriorityDate(c);
  const kept = c.retainedPriorityDate && ISO_DAY.test(c.retainedPriorityDate) && keepsPriorityDate(c) ? c.retainedPriorityDate : null;
  if (kept && (!own || kept < own.date)) return { date: kept, from: "retained" };
  return own;
}

/** Where a case's priority date comes from: its ETA 9089, its I-140, its I-130, or an earlier approved I-140 it keeps. */
export type PriorityDateSource = "eta9089" | "i140" | "i130" | "retained" | "main";

/** Where the date comes from, in words that follow "Priority date <day>, ". */
export const PRIORITY_DATE_SOURCE_WORDS: Record<PriorityDateSource, string> = {
  eta9089: "the ETA 9089's filing day",
  i140: "the I-140's filing day",
  i130: "the I-130's filing day",
  retained: "kept from an earlier approved I-140",
  main: "the main applicant's",
};

/** The same words naming the case's own petition: an EB-4's is the I-360 and an EB-5's the I-526, never the I-140. */
export const prioritySourceWords = (from: PriorityDateSource, c: Parameters<typeof petitionFormOf>[0]): string =>
  from === "i140" ? `the ${petitionFormOf(c)}'s filing day` : PRIORITY_DATE_SOURCE_WORDS[from];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** 8 CFR 204.5(e)(1): only the EB-1, EB-2 and EB-3 classifications (INA 203(b)(1) to (3)) keep an earlier date. */
function keepsPriorityDate(c: { ebCategory?: EbCategory | null; i140Category?: string | null }): boolean {
  if (c.ebCategory) return c.ebCategory !== "EB-4" && c.ebCategory !== "EB-5";
  return c.i140Category !== "EB-4" && c.i140Category !== "EB-5";
}

function ownPriorityDate(c: {
  caseBasis?: CaseBasis | null;
  ebCategory?: EbCategory | null;
  i140Category?: string | null;
  eta9089FilingDate?: string | null;
  i140FilingDate?: string | null;
}): { date: string; from: PriorityDateSource } | null {
  const noLaborCertification = c.ebCategory
    ? !needsLaborCertification(c)
    : c.i140Category === "EB-1" || c.i140Category === "EB-2-NIW";
  if (noLaborCertification) return c.i140FilingDate ? { date: c.i140FilingDate, from: "i140" } : null;
  return c.eta9089FilingDate ? { date: c.eta9089FilingDate, from: "eta9089" } : null;
}
