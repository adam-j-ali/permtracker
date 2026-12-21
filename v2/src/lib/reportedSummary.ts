/**
 * The figures over every case people reported, from every source together (the merged list), as the hourly build
 * works them out (scripts/lib_reported_summary.py) and stores them in `reported_summary`: one for all the data, one
 * for each USCIS office and each consulate with enough cases. Pages read a summary and draw it; nothing here counts.
 *
 * A step's figure covers the cases that finished it in its window (the last 6 months, or 12 when 6 hold too few), so
 * past years never outvote this one. Self-reported and unchecked, apart from the timelines the owner reviewed.
 */

// Relative, not "@convex/": Convex's own functions import this file too (convex/scheduledJobs.ts).
import { WORK_DETAILS, type WorkDetailField } from "../../convex/lib/communityTimeline";

export type StepGroup = "i130" | "h1b" | "pwd" | "perm" | "i140" | "i485" | "consular";

export interface StepMonth {
  /** "2026-11". */
  month: string;
  n: number;
  /** Null when the month holds fewer than the floor: a gap, never a zero. */
  median: number | null;
}

export interface StepFigure {
  id: string;
  label: string;
  group: StepGroup;
  verified: boolean;
  /** How the step chose its cases, when the label alone can't say (the regular I-140's inferred cases). */
  note?: string | null;
  /** The cases behind the figure (in its window), or, with no window, the cases of the last 12 months. */
  n: number;
  /** 183 or 365; null when even 12 months hold too few for a figure. */
  windowDays: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  /** The 6 months before the last 6, when both hold enough cases: the way the step is moving. */
  before: { median: number; n: number } | null;
  /** Every case ever reported for the step, any year. */
  allTime: number;
  months: StepMonth[];
  /**
   * A consulate step over every consulate: the one consulate holding more than half of the figure's cases, and how
   * many, so one consulate's wait never reads as everyone's. Null when none does; absent before Dec 14 2026 and on a
   * consulate's own figures.
   */
  mostAt?: { post: string; n: number } | null;
  /** The window's days in round buckets for a bar chart (scripts/lib_reported_summary.py histogram); null under the
   *  floor, absent before Dec 21 2026. */
  bins?: ReportedBins | null;
}

/** People's days in buckets `width` days wide from day 0; the last bucket holds everyone from `top` days on. */
export interface ReportedBins {
  width: number;
  top: number;
  counts: number[];
}

export interface WaitingSummary {
  open: boolean;
  heardDays: number;
  heard: number;
  byStage: { id: string; label: string; count: number }[];
  lines: { category: string; country: string; counts: (number | null)[]; total: number }[];
  unlisted: number;
  /** The people no line shows, by step (no category or country given, or a line under 5). Absent before Nov 20 2026. */
  unlistedCounts?: (number | null)[];
}

export interface I140Summary {
  category: string;
  premium: "with filing" | "after filing" | "yes" | "none" | "not given";
  reported: number;
  decidedAllTime: number;
  windowDays: number;
  decided: number;
  approvedShare: number | null;
  medianDays: number | null;
  rfeShare: number | null;
}

/** A figure beside the case, worked out like a step (ReportedSummary.side). */
export interface SideFigure extends Omit<StepFigure, "group"> {
  group: "side";
}

export interface ReportedSummary {
  today: string;
  headline: { cases: number; heard: number; heardDays: number; greenCards30: number; i140s30: number; perm30: number };
  /** The week's approvals, the board's shape (RecentApprovals): null counts are under 5. Absent before Nov 20 2026. */
  week?: { from: string; through: string; steps: { id: string; label: string; count: number | null }[] };
  steps: StepFigure[];
  /**
   * Beside the case, never a step of it: each RFE on either form, one value per RFE, so `n` counts RFEs; and a
   * spouse's H-4 papers, the work permit by the way it went in. Absent before Nov 25 2026 (D7).
   */
  side?: SideFigure[];
  waiting: WaitingSummary;
  i140: I140Summary[];
}

export interface PlaceSummary {
  today: string;
  cases: number;
  steps: StepFigure[];
  waiting?: WaitingSummary;
}

/** "the last 6 months" or "the last 12 months". */
export function windowText(days: number | null): string {
  return days !== null && days > 200 ? "the last 12 months" : "the last 6 months";
}

/** The steps of one group, in the journey's order. */
export const stepsIn = (steps: readonly StepFigure[], ...groups: StepGroup[]): StepFigure[] =>
  steps.filter((s) => groups.includes(s.group));

/**
 * Which way a step moved against the 6 months before, as the figure row's trend chip reads it ("15 days slower"; the
 * card or the note beside it names the 6 months before): fewer days is down and good for the person waiting, more is
 * up and bad. Null without both halves.
 */
export function stepTrend(
  s: Pick<StepFigure, "median" | "before">,
): { text: string; dir: "up" | "down" | "level"; tone: "good" | "bad" | "neutral" } | null {
  if (s.median === null || !s.before) return null;
  const d = s.median - s.before.median;
  if (d === 0) return { text: "No change", dir: "level", tone: "neutral" };
  const n = Math.abs(d);
  return {
    text: `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"} ${d < 0 ? "faster" : "slower"}`,
    dir: d < 0 ? "down" : "up",
    tone: d < 0 ? "good" : "bad",
  };
}

/** One consulate's regular immigrant visa interviews people report since the pause (the build's "since-pause"). */
export interface SincePausePost {
  /** The consulate's slug. */
  post: string;
  count: number;
  /** The first and the newest interview day, "2026-12-10"; the month alone ("2026-12") below three reports. */
  first: string;
  newest: string;
}

/** Every consulate with one or more, newest first; one with none isn't listed. People's reports, never State's word. */
export interface SincePause {
  today: string;
  /** The pause's first day, from the hand-kept record. */
  since: string;
  posts: SincePausePost[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_ONLY = /^\d{4}-\d{2}$/;
/** A day, or the month alone a short list keeps (SincePausePost). */
const dayOrMonth = (v: unknown) => DAY.test(String(v)) || MONTH_ONLY.test(String(v));

/** The stored list, keeping only the consulates whose every part reads; null when it isn't one. */
export function parseSincePause(body: string | null | undefined): SincePause | null {
  if (!body) return null;
  try {
    const v = JSON.parse(body) as Partial<SincePause> | null;
    if (!v || typeof v.today !== "string" || typeof v.since !== "string" || !DAY.test(v.since) || !Array.isArray(v.posts)) {
      return null;
    }
    const posts = v.posts.filter(
      (p): p is SincePausePost =>
        typeof p?.post === "string" &&
        Number.isInteger(p.count) &&
        p.count > 0 &&
        dayOrMonth(p.first) &&
        dayOrMonth(p.newest),
    );
    return { today: v.today, since: v.since, posts };
  } catch {
    return null;
  }
}

/** Whose reports date a case: employment-based cases' or family-based cases' (kept apart since Nov 29 2026). */
export type ReportedGroup = "employment" | "family";

/**
 * The stored summary a group's reports are read from (`reported_summary`'s key): every employment-based case ("all"),
 * every family-based one ("family"), or one field office's ("office:<code>", "office-family:<code>"). The site's
 * readers (src/lib/db/reportedSummary.ts) and the Monday email (convex/scheduledJobs.ts) both name them here.
 */
export function reportedSummaryKey(group: ReportedGroup, office?: string | null): string {
  if (office) return group === "family" ? `office-family:${office}` : `office:${office}`;
  return group === "family" ? "family" : "all";
}

/** A stored summary, parsed and checked for the parts every page reads; null when it isn't one. */
export function parseSummary<T extends { today: string; steps: StepFigure[] }>(body: string | null | undefined): T | null {
  if (!body) return null;
  try {
    const v = JSON.parse(body) as T;
    return typeof v?.today === "string" && Array.isArray(v.steps) ? v : null;
  } catch {
    return null;
  }
}

/** One value of one NIW or EB-1 detail, past the floor (the build's "niw-eb1-details", detail_view). */
export interface WorkDetailGroup {
  detail: WorkDetailField;
  /** The detail's value, as the lib's lists name it ("life-sciences", "research", "lawyer"). */
  value: string;
  decided: number;
  approved: number;
  /** Approved over decided, 0 to 1. */
  share: number;
  /** The Wilson 95% interval, in percent. */
  low: number;
  high: number;
}

/** The NIW's and EB-1's decided share approved by each detail: totals only, never a date or a person's row. */
export interface WorkDetailOutcomes {
  today: string;
  /** The decided cases a group needs before it's stored. */
  floor: number;
  niw: WorkDetailGroup[];
  eb1: WorkDetailGroup[];
}

/** The key the build stores them under (scripts/lib_reported_summary.py DETAILS_KEY). */
export const WORK_DETAILS_KEY = "niw-eb1-details";

const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

/**
 * The stored totals, keeping only the groups whose every part reads and that hold the floor's decided cases, so a
 * group under it never shows whatever was stored. Null when it isn't one.
 */
export function parseWorkDetailOutcomes(body: string | null | undefined): WorkDetailOutcomes | null {
  if (!body) return null;
  try {
    const v = JSON.parse(body) as Partial<Record<keyof WorkDetailOutcomes, unknown>> | null;
    if (!v || typeof v.today !== "string" || !isNum(v.floor) || v.floor < 1) return null;
    const floor = v.floor;
    const groups = (list: unknown): WorkDetailGroup[] =>
      (Array.isArray(list) ? (list as Partial<WorkDetailGroup>[]) : []).filter(
        (g): g is WorkDetailGroup =>
          (WORK_DETAILS as readonly unknown[]).includes(g?.detail) &&
          typeof g.value === "string" &&
          isNum(g.decided) &&
          g.decided >= floor &&
          isNum(g.approved) &&
          isNum(g.share) &&
          isNum(g.low) &&
          isNum(g.high),
      );
    return { today: v.today, floor, niw: groups(v.niw), eb1: groups(v.eb1) };
  } catch {
    return null;
  }
}
