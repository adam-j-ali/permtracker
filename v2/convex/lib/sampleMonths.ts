/**
 * The USCIS sample's receipt-month figures and the one rule for which receipt month USCIS has reached (moved here
 * from src/lib/uscisSample.ts on Dec 14 2026, word for word, so Convex reads the same rule the pages do: a filing
 * month follow is told when this rule reaches its month, convex/monthAlerts.ts). Pure, with relative imports only,
 * so the app and Convex both read it; src/lib/uscisSample.ts re-exports every name.
 */
import { wilsonInterval } from "./wilson";

export const SAMPLE_GROUPS = ["approved", "denied", "withdrawn", "closed", "revoked", "rfe", "waiting"] as const;
export type SampleGroup = (typeof SAMPLE_GROUPS)[number];

export interface GroupFigure {
  count: number;
  estimated: number;
  share: number;
  low: number;
  high: number;
}

export interface FormFigure {
  counted: number;
  walked_cases: number;
  drawn_cases: number;
  rest_unknown: boolean;
  rest_share: number | null;
  groups: Record<SampleGroup, GroupFigure>;
}

/** One block's figures: a FormFigure per form, and the estimate's own counts under keys that start with "_". */
export type BlockFigures = Record<string, FormFigure | number | string>;

export const isFormFigure = (key: string, v: FormFigure | number | string | undefined): v is FormFigure =>
  !key.startsWith("_") && typeof v === "object" && v !== null;

/** One form's figures in a block or a month, or null when the sample counted none of it there. */
export function formFigure(figures: BlockFigures, form: string): FormFigure | null {
  const f = figures[form];
  return isFormFigure(form, f) && f.counted > 0 ? f : null;
}

/** `[cases, still open, approved]` by filing month, under each kind's name. */
export type ByKindMonths = Readonly<Partial<Record<string, Readonly<Record<string, readonly [number, number, number]>>>>>;

export interface SampleMonthsDoc {
  as_of: string;
  groups: readonly string[];
  by_month: Record<string, BlockFigures>;
  /** The I-485's months again by the petition filed with it (src/lib/i485FiledWith.ts); absent before that load. */
  kinds?: Readonly<Record<string, ByKindMonths>>;
}

/** Each receipt month holding `form`, newest first, with the form's figures and whether part of the month was walked. */
export function monthFigures(doc: SampleMonthsDoc, form: string): { month: string; figure: FormFigure; walked: boolean }[] {
  return Object.keys(doc.by_month)
    .sort()
    .reverse()
    .flatMap((month) => {
      const m = doc.by_month[month] ?? {};
      const figure = formFigure(m, form);
      if (!figure) return [];
      return [{ month, figure, walked: typeof m._walked_share === "number" && m._walked_share > 0 }];
    });
}

/** One receipt month's decided share for a form (scripts/ingest_uscis_sample.py reached_by_month), with its range. */
export interface DecidedMonth {
  month: string;
  counted: number;
  decided: number;
  low: number;
  high: number;
  /** Approved, with its range; denied or closed; still waiting (or an evidence request). Shares of `counted`. */
  approved?: number;
  approved_low?: number;
  approved_high?: number;
  closed?: number;
  waiting?: number;
  /** Every number in the month was checked: its shares are a count, and its range is the share itself. */
  full?: boolean;
}

/** perm_docs 'uscis_sample_reached': each form's newest receipt months, oldest first. */
export interface SampleReachedDoc {
  as_of: string;
  forms: Record<string, DecidedMonth[]>;
}

/** The fewest cases a filing month needs before its decided share is said or counts as reached. */
export const MONTH_FLOOR = 30;

/**
 * How far USCIS has got with a form, by receipt month: the newest month whose cases our sample checked are at least
 * half decided (at least `min` of them), and the month after it. Shares, never counts, so a month the walk happened
 * to check in full weighs no more than one it sampled. Null when no month is half decided.
 */
export function decidedThrough(doc: SampleReachedDoc, form: string, min = MONTH_FLOOR): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  const rows = [...(doc.forms[form] ?? [])].sort((a, b) => a.month.localeCompare(b.month));
  let at = -1;
  rows.forEach((r, i) => {
    if (r.counted >= min && r.decided >= 0.5) at = i;
  });
  if (at < 0) return null;
  return { reached: rows[at]!, next: rows[at + 1] ?? null };
}

/** One receipt month's progress for a form: where its cases stand, as shares of the cases the sample holds. */
export interface MonthProgress {
  month: string;
  counted: number;
  approved: number;
  /** Denied, revoked or closed. */
  closed: number;
  withdrawn: number;
  /** Still waiting, or waiting on an evidence request. */
  open: number;
  approvedLow: number;
  approvedHigh: number;
  /** Every number in the month was checked, so the shares are a count, with no margin. */
  full: boolean;
  /** Each part's cases, only for a full count: a sampled month's counts are the draw's, not the month's. */
  counts: Record<ProgressPart, number> | null;
}

/** A month's four parts, in the order its bar draws them: decided by outcome, then the cases still open. */
export const PROGRESS_PARTS = ["approved", "closed", "withdrawn", "open"] as const;
export type ProgressPart = (typeof PROGRESS_PARTS)[number];

/**
 * A form's figure (a month's or a block's) folded into the four parts, by `pick` (the share, or the count): approved;
 * denied, revoked or closed; withdrawn; still waiting or on an evidence request. The one rule for which group goes
 * where, so a month's bar and a block's column split alike.
 */
export function progressParts(f: FormFigure, pick: "share" | "count"): Record<ProgressPart, number> {
  const v = (g: SampleGroup) => f.groups[g]?.[pick] ?? 0;
  return {
    approved: v("approved"),
    closed: v("denied") + v("revoked") + v("closed"),
    withdrawn: v("withdrawn"),
    open: v("waiting") + v("rfe"),
  };
}

/**
 * Where a form's cases stand in each receipt month that has ended, newest first (Nov 30 2026: the newest month alone
 * always reads low, its cases barely started, so a reader sees which months USCIS is deciding instead). The month the
 * sample is dated in is still filling and is left out.
 */
export function monthProgress(doc: SampleMonthsDoc, form: string, n = 12): MonthProgress[] {
  const filling = doc.as_of.slice(0, 7);
  return monthFigures(doc, form)
    .filter(({ month }) => month < filling)
    .slice(0, n)
    .map(({ month, figure: f }) => {
      const m = doc.by_month[month];
      const walkedShare = m?._walked_share;
      const whole = m?._whole;
      // The sample marks a month as a count (its whole range read, nothing drawn: _whole, since Nov 30 2026); a file
      // from before says only that every counted case was walked, which is all an older export can show.
      const full = typeof whole === "number" ? whole === 1 && f.drawn_cases === 0
        : f.drawn_cases === 0 && typeof walkedShare === "number" && walkedShare >= 0.999;
      return {
        month,
        counted: f.counted,
        ...progressParts(f, "share"),
        approvedLow: f.groups.approved?.low ?? 0,
        approvedHigh: f.groups.approved?.high ?? 0,
        full,
        counts: full ? progressParts(f, "count") : null,
      };
    });
}

/** The month `n` months before `day`'s own, as YYYY-MM. */
function monthsBefore(day: string, n: number): string {
  return new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1 - n, 1)).toISOString().slice(0, 7);
}

/**
 * The forms whose old open cases are people still waiting for a decision. An I-765 or I-131 filed with a green card
 * application often never gets a decision of its own once that case is approved, and keeps its last waiting status, so
 * a count of those would say something untrue.
 */
export const LONG_WAIT_FORMS: readonly string[] = ["I-485", "I-140", "I-130", "I-751", "N-400"];

/** A form's online cases still open, and those of them filed more than a year ago. */
export interface LongWaits {
  /** Cases still open, over every filing month the sample holds. */
  open: number;
  /** The ones filed in `through` or before, so every one has waited over a year. */
  overYear: number;
  /** `overYear` over `open`. */
  share: number;
  /** The newest filing month counted as over a year: the last one that ended a full year before the sample's day. */
  through: string;
}

/**
 * How many of a form's online cases have waited over `months` months (a year unless a reader picks another span): an
 * open case is one still waiting or on an evidence request (`progressParts`). Only months that ended that long before
 * the sample's day count, so a case filed later in that same calendar month is never called that old early. A month counted in full gives its count; an older one gives
 * the sample's estimate, so the page says "about". Null for a form outside LONG_WAIT_FORMS or with no open case that old.
 */
export function longWaits(doc: SampleMonthsDoc, form: string, months = 12): LongWaits | null {
  if (!LONG_WAIT_FORMS.includes(form)) return null;
  const through = monthsBefore(doc.as_of, months + 1);
  let open = 0;
  let overYear = 0;
  for (const { month, figure } of monthFigures(doc, form)) {
    const n = (figure.groups.waiting?.estimated ?? 0) + (figure.groups.rfe?.estimated ?? 0);
    open += n;
    if (month <= through) overYear += n;
  }
  return open > 0 && overYear > 0 ? { open: Math.round(open), overYear: Math.round(overYear), share: overYear / open, through } : null;
}

/**
 * The newest month at least half decided, by the one reached rule (`decidedThrough`), from `monthProgress`'s rows. The
 * decided range is Wilson's on the cases counted, as scripts/ingest_uscis_sample.py reached_by_month makes it, or the
 * share itself for a month counted in full.
 */
export function monthReached(rows: readonly MonthProgress[], min = MONTH_FLOOR): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  const months: DecidedMonth[] = rows.map((r) => {
    const decided = 1 - r.open;
    const range = r.full ? null : wilsonInterval(decided * r.counted, r.counted);
    return {
      month: r.month,
      counted: r.counted,
      decided,
      low: range ? range.lo / 100 : decided,
      high: range ? range.hi / 100 : decided,
      approved: r.approved,
      approved_low: r.approvedLow,
      approved_high: r.approvedHigh,
      closed: r.closed + r.withdrawn,
      waiting: r.open,
      full: r.full,
    };
  });
  return decidedThrough({ as_of: "", forms: { _: months } }, "_", min);
}

/**
 * The month USCIS has reached for a form, from the sample's months record: the one rule the blocks page, each form's
 * month pages and the signed-in app's receipt card all read, so none can name another month (Dec 2 2026: the app read
 * a second record and said January 2026 for the I-131 where the page said December 2025).
 */
export function formReached(doc: SampleMonthsDoc, form: string, min = MONTH_FLOOR): { reached: DecidedMonth; next: DecidedMonth | null } | null {
  return monthReached(monthProgress(doc, form, Number.POSITIVE_INFINITY), min);
}
