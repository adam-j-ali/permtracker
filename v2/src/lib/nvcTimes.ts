/**
 * The National Visa Center's three steps and how far behind each is, from State's weekly NVC Timeframes page
 * (perm_docs['nvc_timeframes']): what each step is called, its weeks, and the day it should reach a day someone sent
 * something. The page, the box on other pages and the chart read this one list.
 */
import { addDaysToISO } from "@convex/lib/dateValidation";

/** The National Visa Center's weekly readings (scripts/ingest_nvc_timeframes.py), newest first. */
export interface NvcReading {
  asOf: string;
  createdThrough: string;
  reviewedThrough: string;
  creationLagDays: number;
  reviewLagDays: number;
  /** The day of the questions NVC is answering now; absent on weeks read before this line was kept. */
  inquiriesThrough?: string;
  inquiryLagDays?: number;
}

export const NVC_TIMES_PATH = "/nvc-processing-times";
/** The chart of every week kept, on that page. */
export const NVC_WEEKS_ID = "week-by-week";

export type NvcStepKey = "cases" | "documents" | "questions";

export interface NvcStep {
  key: NvcStepKey;
  /** The line over the day it has reached. */
  doing: string;
  /** The step in two words, for a key and a choice. */
  name: string;
  /** What the reader's own day is, for this step. */
  yours: string;
  through: (r: NvcReading) => string | undefined;
  lag: (r: NvcReading) => number | undefined;
}

export const NVC_STEPS: readonly NvcStep[] = [
  { key: "cases", doing: "Creating cases received on", name: "New cases", yours: "The day USCIS sent your case to NVC", through: (r) => r.createdThrough, lag: (r) => r.creationLagDays },
  { key: "documents", doing: "Reviewing documents sent on", name: "Documents", yours: "The day you submitted your documents", through: (r) => r.reviewedThrough, lag: (r) => r.reviewLagDays },
  { key: "questions", doing: "Answering questions sent on", name: "Questions", yours: "The day you sent your question", through: (r) => r.inquiriesThrough, lag: (r) => r.inquiryLagDays },
];

/** The steps State's newest page gives a day for. */
export const nvcStepsIn = (newest: NvcReading): NvcStep[] => NVC_STEPS.filter((s) => s.through(newest) && Number.isFinite(s.lag(newest)));

export interface NvcWeek {
  asOf: string;
  /** Days behind that week. */
  lag: number;
}

/** One step's weeks, newest first, at most `most` of them; a week that doesn't give the step is left out. */
export function nvcWeeks(step: NvcStep, readings: readonly NvcReading[], most = Infinity): NvcWeek[] {
  return readings.slice(0, most).flatMap((r) => {
    const lag = step.lag(r);
    return lag !== undefined && Number.isFinite(lag) ? [{ asOf: r.asOf, lag }] : [];
  });
}

/** The weeks an estimate's early and late ends come from: about three months. */
const PACE_WEEKS = 12;

export type NvcReach =
  | { reached: true; through: string }
  /** `on` is at the newest week's pace; `from` and `to` at the quickest and slowest of the recent weeks. */
  | { reached: false; through: string; on: string; from: string; to: string };

/**
 * Whether the National Visa Center has reached a day, and when it should if it hasn't: that day plus how far behind the
 * step is. Never a day State's own page has already ruled out: past `asOf`, since the page would show it reached.
 */
export function nvcReaches(step: NvcStep, sent: string, readings: readonly NvcReading[]): NvcReach | null {
  const newest = readings[0];
  const through = newest && step.through(newest);
  const weeks = nvcWeeks(step, readings, PACE_WEEKS);
  if (!newest || !through || weeks.length === 0) return null;
  if (sent <= through) return { reached: true, through };
  const lags = weeks.map((w) => w.lag);
  const next = addDaysToISO(newest.asOf, 1);
  const day = (lag: number) => {
    const d = addDaysToISO(sent, lag);
    return d < next ? next : d;
  };
  return { reached: false, through, on: day(weeks[0]!.lag), from: day(Math.min(...lags)), to: day(Math.max(...lags)) };
}
