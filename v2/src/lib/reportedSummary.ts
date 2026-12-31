/**
 * The figures over every case people reported, from every source together (the merged list), as the hourly build
 * works them out (scripts/lib_reported_summary.py) and stores them in `reported_summary`: one for all the data, one
 * for each USCIS office and each consulate with enough cases. Pages read a summary and draw it; nothing here counts.
 *
 * A step's figure covers the cases that finished it in its window (the last 6 months, or 12 when 6 hold too few), so
 * past years never outvote this one. Self-reported and unchecked, apart from the timelines the owner reviewed.
 */

// Relative, not "@convex/": Convex's own functions import this file too (convex/scheduledJobs.ts).
import type { WorkDetailField } from "../../convex/lib/communityTimeline";
import { formatInt, formatShareOf } from "../../convex/lib/format";

/** Every step people report dates for: the ones on the road through an employer, and the I-130, which isn't. */
export const REPORTED_GROUPS = ["i130", "h1b", "pwd", "perm", "i140", "i485", "consular"] as const;
export type StepGroup = (typeof REPORTED_GROUPS)[number];

export interface StepMonth {
  /** "2026-11". */
  month: string;
  n: number;
  /** Null when the month holds fewer than the floor: a gap, never a zero. */
  median: number | null;
}

/** How many months back a "how soon" box's month-by-month lines go. */
export const MONTH_ROWS = 6;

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
  /** The average of the same cases, and the days nine in ten of them were done within; absent before Dec 21 2026. */
  mean?: number | null;
  p90?: number | null;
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
  /** How many of the window's cases took each number of months or less: [months, cases]; null under the floor, absent
   *  before Dec 22 2026. */
  within?: readonly (readonly [number, number])[] | null;
  /**
   * Who isn't in the figure: began the step and report no end, over the figure's window plus its long wait
   * (scripts/lib_reported_summary.py still_waiting). Null under 5, and absent before Dec 31 2026.
   */
  open?: number | null;
  /** Of `open`, how many have already waited longer than `p75`; null with no figure or under 5. */
  openLonger?: number | null;
  /** Of the people who began 6 to 18 months ago, how many report the end; null under 10. */
  doneShare?: { of: number; done: number } | null;
}

/** People's days in buckets `width` days wide from day 0; the last bucket holds everyone from `top` days on. */
export interface ReportedBins {
  width: number;
  top: number;
  counts: number[];
}

/** The fewest people a share is said of. */
export const SHARE_MIN_PEOPLE = 20;

/**
 * The whole percent of the bucketed people who took more (or fewer) days than `days`, never overstated: only buckets
 * wholly past the one `days` falls in are counted, and the percent is rounded down. With the count it's out of; null
 * under SHARE_MIN_PEOPLE.
 */
export function shareBeyond(bins: ReportedBins | null | undefined, days: number, side: "more" | "fewer"): { percent: number; of: number } | null {
  if (!bins || days < 0) return null;
  const of = bins.counts.reduce((a, b) => a + b, 0);
  if (of < SHARE_MIN_PEOPLE) return null;
  const at = Math.min(Math.floor(days / bins.width), bins.counts.length - 1);
  const past = side === "more" ? bins.counts.slice(at + 1) : bins.counts.slice(0, at);
  // Capped at 99: a bucketed share never reads as everyone.
  return { percent: Math.min(99, Math.floor((100 * past.reduce((a, b) => a + b, 0)) / of)), of };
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
  /** The same waits' average, and the days nine in ten were decided within; absent before Dec 21 2026. */
  meanDays?: number | null;
  p90Days?: number | null;
  /** Got an RFE or a NOID, of those decided in the window whose source asks it of everyone (`rfeOf` of them). */
  rfeShare: number | null;
  rfeOf?: number;
}

/** The I-130s people reported filing in one month: from 5 people. */
export interface I130Month {
  month: string;
  people: number;
  approved: number;
  /** The days by which half of all of them, open ones included, were approved; null until half are. */
  halfDays: number | null;
}

/** Of the I-485s approved in the last 12 months whose report says how the interview went, how many came without one: from 5 people. */
export interface InterviewShare {
  answered: number;
  waived: number;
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
  /** Null under 5 people who say. Absent before Dec 27 2026. */
  interviews?: InterviewShare | null;
  /** `interviews` over every other time frame a reader can pick, by timeFrameKey ("3", "all"). */
  interviewFrames?: Frames<InterviewShare | null>;
  i140: I140Summary[];
  /** Notices of intent to deny on an I-140 or I-485, never among the RFEs: null under 5, its outcomes null under 5 decided. Absent before Dec 26 2026, and on the family summary. */
  noids?: { reported: number; decided: number | null; approved: number | null } | null;
  /**
   * Employment-based cases by the status held while they waited (lib HELD_STATUSES' ids): the I-485's days to its approval
   * over the last year, and of the people asked here with a decision, how many had an RFE. Each pair null under 5 people.
   * Absent before Dec 26 2026, and on the family summary.
   */
  heldStatuses?: HeldStatusRow[];
  /** `heldStatuses` over every other time frame a reader can pick, by timeFrameKey. */
  heldStatusFrames?: Frames<HeldStatusRow[]>;
  /** TPS on Form I-821, the median wait from filing to approval over the last year in whole months, by the country it's for (ISO code). Absent until a country has enough people. */
  tpsCountries?: TpsCountryRow[];
  /** `tpsCountries` over every other time frame a reader can pick, by timeFrameKey. */
  tpsCountryFrames?: Frames<TpsCountryRow[]>;
  /** The family summary's I-130s by filing month (the priority date's month), oldest first. Absent before Dec 22 2026. */
  i130Months?: I130Month[];
}

/** A figure the build stores once for each time frame besides the standing 12 months, by timeFrameKey. */
export type Frames<T> = Readonly<Record<string, T>>;

export interface HeldStatusRow {
  id: string;
  n: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  asked: number | null;
  rfes: number | null;
  mean?: number | null;
  p90?: number | null;
}

export interface TpsCountryRow {
  id: string;
  n: number;
  months: number;
  /** In whole months too. */
  mean?: number | null;
  p90?: number | null;
}

export interface PlaceSummary {
  today: string;
  cases: number;
  steps: StepFigure[];
  /** The I-140 rows of the cases here, one a kind of premium (scripts/lib_reported_summary.py CENTER_STEPS). */
  i140Steps?: StepFigure[];
  waiting?: WaitingSummary;
  /** An office's own, as ReportedSummary's. */
  interviews?: InterviewShare | null;
  interviewFrames?: Frames<InterviewShare | null>;
}

/** "the last 6 months" or "the last 12 months". */
/**
 * The average beside a median, from the same cases, and the days nine in ten took or less: "average 240 days, 9 in 10
 * within 410". The median leads everywhere because a few very long waits pull the average up. Null for a figure with
 * too few cases, or one stored before the average was counted.
 */
export function averageWords(s: { mean?: number | null; p90?: number | null }, unit: "day" | "month" = "day"): string | null {
  if (typeof s.mean !== "number") return null;
  const average = `average ${formatInt(s.mean)} ${unit}${s.mean === 1 ? "" : "s"}`;
  return typeof s.p90 === "number" ? `${average}, 9 in 10 within ${formatInt(s.p90)}` : average;
}

export interface WithinRow {
  months: number;
  /** "2 months". */
  label: string;
  count: number;
  /** "4.9%", never rounded to a clean 0% or 100% the counts don't hold; "none" for no case. */
  share: string;
  ratio: number;
}

/**
 * "Did anyone get it within 2 months?", for one step: each number of months with how many of the same cases took that
 * long or less. It stops at the first mark that holds every case. Empty without counts.
 */
export function withinRows(s: { n: number; within?: readonly (readonly [number, number])[] | null }): WithinRow[] {
  if (!s.within || s.n <= 0) return [];
  const full = s.within.findIndex(([, count]) => count >= s.n);
  const kept = full < 0 ? s.within : s.within.slice(0, full + 1);
  return kept.map(([months, count]) => ({
    months,
    label: `${months} ${months === 1 ? "month" : "months"}`,
    count,
    share: count === 0 ? "none" : formatShareOf(count, s.n),
    ratio: count / s.n,
  }));
}

/** The part of a step's figure "how soon" draws, so a page sends the browser no more than that. */
export const howSoonFigure = (s: StepFigure): Pick<StepFigure, "n" | "median" | "p25" | "p75" | "within" | "windowDays" | "months" | "open" | "openLonger"> => ({
  n: s.n,
  median: s.median,
  p25: s.p25,
  p75: s.p75,
  within: s.within,
  open: s.open,
  openLonger: s.openLonger,
  windowDays: s.windowDays,
  months: s.months.slice(-MONTH_ROWS),
});

/** The marks in one line: "Within 1 month 1.6%, 2 months 4.9%, 3 months 13%". Null without counts. */
export function withinWords(s: { n: number; within?: readonly (readonly [number, number])[] | null }): string | null {
  const rows = withinRows(s);
  return rows.length ? `Within ${rows.map((r) => `${r.label} ${r.share}`).join(", ")}.` : null;
}

/** Why the median comes first, in the words every page that shows both uses. */
export const WHY_MEDIAN =
  "The typical wait is the middle case: half took less, half took more. A few very long waits pull an average up, so it reads longer than most people waited. Both come from the same cases.";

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
  /** The first and the newest interview day, "2026-12-10"; the month alone ("2026-12") when that day isn't public already. */
  first: string;
  newest: string;
  /** When its interviews began again, by the build's rule (interviews_again), printed as `first` is; absent while that doesn't hold. */
  again?: string;
}

/** Every consulate with three reports or more, newest first. People's reports, never State's word. */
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
/** The lib's WORK_DETAILS, held here by its type alone: a page that draws a figure needn't carry the form's whole lib. */
const DETAIL_FIELDS: Record<WorkDetailField, true> = { workField: true, workSector: true, filedBy: true };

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
          typeof g?.detail === "string" && Object.keys(DETAIL_FIELDS).includes(g.detail) &&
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
