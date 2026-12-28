/**
 * Each consulate's "What people report", as the server's hourly build works it out (scripts/lib_reported_summary.py
 * report_view) and stores it in `reported_summary` ("reports:<slug>", "reports:all", "reports:_none"). The build
 * counts every figure and holds each one to the three-report floor; this module only puts the form's own words and
 * order (convex/lib/consularReport.ts) on the ids it stored, and counts nothing.
 */

import {
  CANCELLED_BY,
  EXPEDITE_ANSWERS,
  HOLD_REASONS,
  REFUSAL_GROUNDS,
  REPORT_CATEGORIES,
  REPORT_OUTCOMES,
  SLIP_COLORS,
  YES_NO_UNSURE,
  linesFor,
  type ReportCategoryId,
} from "@/lib/consularReport";

export interface ReportCount {
  id: string;
  label: string;
  count: number;
}
export interface ReportWindow {
  days: number;
  /** Every report the window holds: a number of reports says nothing about anyone. */
  total: number;
  /** The breakdown shows only from the floor. */
  open: boolean;
  byOutcome: ReportCount[];
}
/** A calendar month's reports, by the day of each one's newest step; only months past the floor are stored. */
export interface ReportMonth {
  month: string;
  total: number;
  byOutcome: ReportCount[];
  decided: number;
  g221: number;
}

/** A consulate's months for the index's pick: [month, reports, results, 221(g)]. */
export type PostReportMonths = Readonly<Record<string, [month: string, total: number, decided: number, g221: number][]>>;

/**
 * After the interview or drop box: how many finished and how many still wait. The pair comes from the floor, and the
 * median only from the floor of finished, so a median of the finished never shows without the count still waiting.
 */
export interface AfterView {
  finished: number | null;
  waiting: number | null;
  median: number | null;
  mean?: number | null;
  p90?: number | null;
}
export interface ReportCategoryCell {
  id: ReportCategoryId;
  label: string;
  /** Reports in the last 90 days; null under the floor. */
  count: number | null;
  open: boolean;
  byOutcome: ReportCount[];
  /** The exact categories reported (EB-2, F2A...), when the cell is open and anyone gave one. */
  byLine: ReportCount[];
  /** The NVC-to-interview median for this kind of visa; null under the floor. */
  waitMedian: number | null;
  after: AfterView;
}
export interface ReportWeek {
  /** The Monday the week starts. */
  start: string;
  /** Interviews held that week; null under the floor. */
  count: number | null;
  /** The week holds today, so it's still filling. */
  partial: boolean;
}
export interface ReportView {
  today: string;
  total: number;
  /** The fewest reports a figure needs. */
  floor: number;
  windows: ReportWindow[];
  categories: ReportCategoryCell[];
  weeks: ReportWeek[];
  /** Empty for a view stored before months were counted. */
  months: ReportMonth[];
  /** Interviews with a result, and how many were a 221(g); null under the floor. */
  results: { days: number; n: number | null; g221: number | null; share: number | null; holdReasons: ReportCount[] };
  /** What refusals and 221(g)s said in the same days; each empty under the floor, and for a view stored before they were counted. */
  answers: { days: number; grounds: (ReportCount & { kinds: ReportCount[] })[]; slips: (ReportCount & { cleared: number })[]; emailDocs: ReportCount[] };
  /** Interviews cancelled or moved, and who did it among the reports that say; empty under the floor. */
  moved: { days: number; n: number | null; byWho: ReportCount[] };
  /** NVC's month to the interview, over interviews held in the window; null under the floor. */
  wait: { days: number; n: number | null; median: number | null; mean?: number | null; p90?: number | null };
  /** Open appointment slots people saw; null when the stored view predates them or nobody saw one in the last year. */
  slots: SlotView | null;
  /** Expedited appointments people asked for; null when the stored view predates them or there are too few. */
  expedites: ExpediteView | null;
  /** A K-1's I-129F, filed to approved and approved to the interview; null until one of them has enough reports. */
  k1: K1View | null;
}

/** Days over the K-1 reports whose step ended in the last `days` days; null under the floor. */
export interface K1View {
  days: number;
  petition: { n: number | null; median: number | null; mean?: number | null; p90?: number | null };
  interview: { n: number | null; median: number | null; mean?: number | null; p90?: number | null };
}

/**
 * Open appointment slots people saw at the consulate: how many reports in the last `days` days, and the newest day one
 * was seen in the last year, as "YYYY-MM-DD", or "YYYY-MM" (the month alone) under the floor.
 */
export interface SlotView {
  days: number;
  count: number;
  newest: string;
}

/**
 * Expedited appointments asked for in the last `days` days: how many, how many were answered (approved or refused),
 * each answer's count, and the share approved over the answered, null under the floor of answered.
 */
export interface ExpediteView {
  days: number;
  asked: number;
  answered: number;
  byAnswer: ReportCount[];
  share: number | null;
}

interface StoredSlots {
  days: number;
  count: number;
  newest: string | null;
}
interface StoredExpedites {
  days: number;
  asked: number | null;
  answered: number | null;
  byAnswer: Counts;
  share: number | null;
}

/** The consulates with the most reports in the last 30 days, each from the floor (the index page's panel). */
export interface BusiestPost {
  post: string;
  reports30: number;
  results: number | null;
  g221: number | null;
}

type Counts = Readonly<Record<string, number>>;

/** What the build stores: counts keyed by the form's ids, and a cell only for a kind of visa someone reported. */
export interface StoredReportView {
  today: string;
  total: number;
  floor: number;
  windows: { days: number; total: number; open: boolean; byOutcome: Counts }[];
  categories: Readonly<Record<string, Omit<ReportCategoryCell, "id" | "label" | "byOutcome" | "byLine"> & { byOutcome: Counts; byLine: Counts }>>;
  weeks: ReportWeek[];
  months?: (Omit<ReportMonth, "byOutcome"> & { byOutcome: Counts })[];
  postMonths?: PostReportMonths;
  results: Omit<ReportView["results"], "holdReasons"> & { holdReasons: Counts };
  /** Absent from a view stored before they were counted. */
  answers?: { days: number; grounds: Readonly<Record<string, { n: number; kinds: Counts }>>; slips: Readonly<Record<string, { n: number; cleared: number }>>; emailDocs: Counts };
  moved: Omit<ReportView["moved"], "byWho"> & { byWho: Counts };
  wait: ReportView["wait"];
  /** Absent from a view stored before open slots and expedite requests were counted. */
  slots?: StoredSlots;
  expedites?: StoredExpedites;
  /** Absent from a view stored before a K-1's petition was counted. */
  k1?: K1View;
  busiest?: BusiestPost[];
}

/** Counts in a list's order with its words, leaving out answers nobody gave. */
function labelled(counts: Counts, list: readonly { id: string; label: string }[]): ReportCount[] {
  return list.flatMap((x) => {
    const n = counts[x.id];
    return n ? [{ id: x.id, label: x.label, count: n }] : [];
  });
}

const NOBODY: Omit<ReportCategoryCell, "id" | "label"> = {
  count: null,
  open: false,
  byOutcome: [],
  byLine: [],
  waitMedian: null,
  after: { finished: null, waiting: null, median: null },
};

/** A stored view with the form's words on it: every kind of visa in the form's order, one nobody reported empty. */
export function reportView(s: StoredReportView): ReportView {
  return {
    today: s.today,
    total: s.total,
    floor: s.floor,
    windows: s.windows.map((w) => ({ ...w, byOutcome: labelled(w.byOutcome, REPORT_OUTCOMES) })),
    categories: REPORT_CATEGORIES.map((c) => {
      const cell = s.categories[c.id];
      return cell
        ? { ...cell, id: c.id, label: c.label, byOutcome: labelled(cell.byOutcome, REPORT_OUTCOMES), byLine: labelled(cell.byLine, linesFor(c.id)) }
        : { ...NOBODY, id: c.id, label: c.label };
    }),
    weeks: s.weeks,
    months: (s.months ?? []).map((m) => ({ ...m, byOutcome: labelled(m.byOutcome, REPORT_OUTCOMES) })),
    results: { ...s.results, holdReasons: labelled(s.results.holdReasons, HOLD_REASONS) },
    answers: {
      days: s.answers?.days ?? s.results.days,
      grounds: REFUSAL_GROUNDS.flatMap((x) => {
        const got = s.answers?.grounds[x.id];
        return got ? [{ id: x.id, label: x.label, count: got.n, kinds: labelled(got.kinds, REPORT_CATEGORIES) }] : [];
      }),
      slips: SLIP_COLORS.flatMap((x) => {
        const got = s.answers?.slips[x.id];
        return got ? [{ id: x.id, label: x.label, count: got.n, cleared: got.cleared }] : [];
      }),
      emailDocs: labelled(s.answers?.emailDocs ?? {}, YES_NO_UNSURE),
    },
    moved: { ...s.moved, byWho: labelled(s.moved.byWho, CANCELLED_BY) },
    wait: s.wait,
    slots: s.slots && s.slots.newest ? { days: s.slots.days, count: s.slots.count, newest: s.slots.newest } : null,
    expedites:
      s.expedites && s.expedites.asked !== null && s.expedites.answered !== null
        ? {
            days: s.expedites.days,
            asked: s.expedites.asked,
            answered: s.expedites.answered,
            byAnswer: labelled(s.expedites.byAnswer, EXPEDITE_ANSWERS),
            share: s.expedites.share,
          }
        : null,
    k1: s.k1 && (s.k1.petition.median !== null || s.k1.interview.median !== null) ? s.k1 : null,
  };
}

/** A stored body, parsed and checked for the parts every page reads; null when it isn't one. */
export function parseReportView(body: string | null | undefined): StoredReportView | null {
  if (!body) return null;
  try {
    const v = JSON.parse(body) as StoredReportView;
    return typeof v?.today === "string" && Array.isArray(v.windows) && Array.isArray(v.weeks) && typeof v.categories === "object" && v.categories !== null
      ? v
      : null;
  } catch {
    return null;
  }
}
