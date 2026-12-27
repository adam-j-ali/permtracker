/**
 * What a saved case is waiting on at the National Visa Center, and when it should get there: the case's own day set
 * against State's weekly page (nvcTimes.ts nvcReaches, the one rule). The case page, the person's journey, the home
 * page and the notice (convex/lib/nvcDayNotice.ts) all read this.
 *
 * TWO STEPS, NEVER BOTH. The DS-260's day once it's in, until NVC says the case is documentarily complete; before that,
 * the day USCIS sent the petition to NVC, until a day, a letter or a number says the case is made.
 */
import { NO_GREEN_CARD_BASES, greenCardPathOf, type GreenCardFields } from "@convex/lib/perm/greenCard";
import { daysBetween } from "@convex/lib/time";
import { longDate } from "@convex/lib/months";
import type { FigureTrend } from "@/components/data/FigureRow";
import type { RoadWindow } from "@/lib/caseRoadView";
import { nvcDirection } from "@/lib/nvcDirection";
import { NVC_STEPS, NVC_TIMES_PATH, nvcReaches, nvcWeeks, type NvcReach, type NvcReading, type NvcStep } from "@/lib/nvcTimes";

export type NvcOwnStep = "cases" | "documents";

export interface NvcWait {
  key: NvcOwnStep;
  step: NvcStep;
  /** The case's own day: when USCIS sent it to NVC, or when the DS-260 went in. */
  sent: string;
}

/** NVC's own page, at the box that takes a day. */
export const NVC_YOURS_HREF = `${NVC_TIMES_PATH}#yours`;

/** Any of these says NVC is done with the case, whether or not the documentarily complete day was entered. */
const PAST_NVC = [
  "nvcDocumentarilyCompleteDate", "consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate",
  "visaRefusalDate", "visaIssuedDate", "usEntryDate", "cardProducedDate", "cardReceivedDate",
] as const;
/** Any of these says NVC has made the case, so its creation is past. */
const CASE_MADE = ["nvcReceivedDate", "nvcCaseNumber", "nvcWelcomeLetterDate", "nvcFeesPaidDate"] as const;
/** Roads that never reach NVC for an immigrant visa: a date left on one from before says nothing. */
const NOT_THIS_ROAD: ReadonlySet<unknown> = new Set([...NO_GREEN_CARD_BASES, "asylum"]);

/** Whether an open case ends with an immigrant visa at a consulate. */
export function finishesAbroad(c: Record<string, unknown>): boolean {
  return c.caseStatus !== "closed" && c.caseStatus !== "complete" && !NOT_THIS_ROAD.has(c.caseBasis) && greenCardPathOf(c as GreenCardFields) === "consular";
}

/** Any of these says the interview is behind the case. */
const PAST_INTERVIEW = ["consularAdminProcessingDate", "visaRefusalDate", "visaIssuedDate", "usEntryDate", "cardProducedDate", "cardReceivedDate"] as const;

/** Whether a case that ends at a consulate still waits for its interview there: none saved yet, or its day hasn't passed. */
export function awaitsInterview(c: Record<string, unknown>, today: string): boolean {
  const on = c.consularInterviewDate;
  return finishesAbroad(c) && !PAST_INTERVIEW.some((f) => c[f]) && !(typeof on === "string" && on !== "" && on < today);
}

/** What the case is waiting on NVC for, or null when it isn't, or has no day to go by. */
export function nvcWaitOf(caseData: object, today: string): NvcWait | null {
  const c = caseData as Record<string, unknown>;
  if (!finishesAbroad(c) || PAST_NVC.some((f) => c[f])) return null;
  const key: NvcOwnStep | null = c.ds260SubmittedDate ? "documents" : CASE_MADE.some((f) => c[f]) ? null : "cases";
  const sent = key === "documents" ? c.ds260SubmittedDate : key === "cases" ? c.nvcSentDate : null;
  if (!key || typeof sent !== "string" || !sent || sent > today) return null;
  return { key, step: NVC_STEPS.find((s) => s.key === key)!, sent };
}

export interface NvcOwnDay {
  key: NvcOwnStep;
  sent: string;
  reach: NvcReach;
  /** The answer in one sentence. */
  line: string;
  /** What the answer rests on, or what to do now. */
  more: string;
  /** Whether that step is getting faster or slower; null until there's a month to compare with. */
  trend: FigureTrend | null;
}

const day = (iso: string) => longDate(iso) ?? iso;

/** What that day is, over the day itself, on every page that prints one. */
export const NVC_REACHES = "NVC reaches your case";

/** The same answer as a window, for the pages that list one a case; null once NVC is there, or its days have passed. */
export function nvcWindow(own: NvcOwnDay | null, today: string): RoadWindow | null {
  if (!own || own.reach.reached || own.reach.to < today) return null;
  return { step: "consular", from: own.reach.from, to: own.reach.to, likely: own.reach.on, source: "estimate", basis: "nvc", started: own.sent, startedAs: nvcStartedAs(own.key) };
}

/** What the case's own day was, over the bar that starts on it. */
export const nvcStartedAs = (key: NvcOwnStep): string => (key === "cases" ? "Received" : "Sent");

/** The case's answer from the weekly readings (newest first), or null when it's waiting on nothing they can date. */
export function nvcOwnDay(caseData: object, readings: readonly NvcReading[], today: string): NvcOwnDay | null {
  const wait = nvcWaitOf(caseData, today);
  const reach = wait && nvcReaches(wait.step, wait.sent, readings);
  if (!wait || !reach) return null;
  const { key, sent, step } = wait;
  return {
    key,
    sent,
    reach,
    line: nvcLine(key, sent, reach),
    more: reach.reached
      ? key === "cases"
        ? "If its welcome letter hasn't come, ask with State's Public Inquiry Form. Add the case number here once you have it."
        : "Check CEAC, where its answer is posted: documentarily complete, or what it still needs."
      : reach.from === reach.to
        ? "That's an estimate, at this week's pace."
        : `That's an estimate, at this week's pace. The last three months' quickest and slowest weeks give ${day(reach.from)} to ${day(reach.to)}.`,
    trend: nvcDirection(nvcWeeks(step, readings)),
  };
}

function nvcLine(key: NvcOwnStep, sent: string, reach: NvcReach): string {
  const theirs = key === "cases" ? `cases it received ${day(sent)}` : `documents sent ${day(sent)}`;
  return reach.reached ? `NVC has reached ${theirs}.` : `NVC should reach ${theirs} about ${day(reach.on)}.`;
}

/**
 * The day State's page first showed the step past a case's day, or null when it hasn't reached it. Null too when every
 * reading kept already had it: when it got there isn't known.
 */
export function nvcReachedOn(step: NvcStep, sent: string, readings: readonly NvcReading[]): string | null {
  let first: string | null = null;
  for (const r of readings) {
    const through = step.through(r);
    if (!through) continue;
    if (through < sent) return first;
    first = r.asOf;
  }
  return null;
}

/** A notice is news for this long after State's page first showed it; a day typed in long after isn't told. */
export const NVC_NEWS_DAYS = 14;

/** The step NVC has newly reached for a case, for its one notice; null when there's nothing new. */
export function nvcNewlyReached(caseData: object, readings: readonly NvcReading[], today: string): NvcWait | null {
  const wait = nvcWaitOf(caseData, today);
  const on = wait && nvcReachedOn(wait.step, wait.sent, readings);
  return on && daysBetween(on, today) <= NVC_NEWS_DAYS ? wait : null;
}
