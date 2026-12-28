/**
 * Where a case's recruitment stands: each step's days and whether it's over, the days the PERM can be filed on, and
 * what's still missing. It puts the rules beside each other (dates/filingWindow.ts, dates/pwdValidity.ts,
 * isRecruitmentComplete.ts) and adds none of its own.
 */
import { easternDay } from "../../time";
import {
  calculateFilingWindow,
  calculateRecruitmentWindowFromCase,
  getFirstRecruitmentDate,
  getMethodLatestDate,
  getReadyToFileDate,
  getRecruitmentOverDate,
  type MethodDateFields,
  type RecruitmentWindow,
} from "../dates/filingWindow";
import { methodFirstDay, pwdFilingLimitFromCase, pwdStepLimitFromCase } from "../dates/pwdValidity";
import { ADDITIONAL_STEPS_REQUIRED, additionalStepsTaken, isProfessionalRecruitmentComplete, isRecruitmentComplete } from "./isRecruitmentComplete";

/** The case fields recruitment is read from. */
export interface RecruitmentDays {
  pwdDeterminationDate?: string;
  pwdExpirationDate?: string;
  jobOrderStartDate?: string;
  jobOrderEndDate?: string;
  sundayAdFirstDate?: string;
  sundayAdSecondDate?: string;
  sundayAdSecondInJournal?: boolean;
  noSundayPaper?: boolean;
  noticeOfFilingStartDate?: string;
  noticeOfFilingEndDate?: string;
  isProfessionalOccupation?: boolean;
  additionalRecruitmentStartDate?: string;
  additionalRecruitmentEndDate?: string;
  additionalRecruitmentMethods?: (MethodDateFields & { method: string })[];
}

export type RecruitmentPartKey = "jobOrder" | "sundayAds" | "notice" | "extraSteps";

/** A day the rule needs that the case doesn't hold; the extra steps are counted (`stepsToAdd`), never named. */
export type MissingRecruitmentDay =
  | "jobOrderStartDate"
  | "jobOrderEndDate"
  | "sundayAdFirstDate"
  | "sundayAdSecondDate"
  | "noticeOfFilingStartDate"
  | "noticeOfFilingEndDate";

export interface RecruitmentPart {
  key: RecruitmentPartKey;
  from?: string;
  to?: string;
  /** "empty": nothing is in. "partly": a day the rule needs is still missing. The rest have every day, read against today. */
  state: "empty" | "partly" | "ahead" | "running" | "over";
  missing: readonly MissingRecruitmentDay[];
  /** How many extra steps are still to add. */
  stepsToAdd: number;
}

export interface RecruitmentStanding {
  /** The steps this job needs, in the rule's order: the extra steps only for a job that needs a degree. */
  parts: readonly RecruitmentPart[];
  /** Whether any step has a day. */
  begun: boolean;
  /** Every day the rule needs is in. */
  complete: boolean;
  /** The day the last step ends, the last extra step included, once every day is in. */
  overOn?: string;
  /** Every day is in and the last one is past. */
  over: boolean;
  /** The day the first step has to begin by, while none that starts the wage determination's clock has: its last day. */
  beginBy?: string;
  /** The day every step has to be done by, once one has begun, and whether the wage determination sets it. */
  finishBy: RecruitmentWindow | null;
  /** The first day the PERM can be filed, once every day is in. */
  opens?: string;
  /** No sooner than this by the days in so far, a day still missing only ever moving it later; `opens` once all are in. */
  soonest?: string;
  /** The last day it can be filed, known from the first step on. */
  closes?: string;
  /** The wage determination ends on that day, sooner than the first step alone would close it. */
  closesByWage: boolean;
  /** Every day is in, and the first day to file would come after the last one. */
  noDayToFile: boolean;
}

const firstOf = (days: (string | undefined)[]) => days.filter((d): d is string => !!d).sort()[0];
const lastOf = (days: (string | undefined)[]) => days.filter((d): d is string => !!d).sort().pop();

/** The days recruitment is read from, off a stored case: an empty box or a cleared date is no day. */
export function recruitmentDaysOf(c: Readonly<Record<string, unknown>>): RecruitmentDays {
  return Object.fromEntries(Object.entries(c).map(([field, value]) => [field, value === null || value === "" ? undefined : value])) as RecruitmentDays;
}

function partOf(key: RecruitmentPartKey, days: { from?: string; to?: string; missing: MissingRecruitmentDay[]; stepsToAdd?: number; endsOnItsDay?: boolean }, today: string): RecruitmentPart {
  const { from, to, missing, stepsToAdd = 0, endsOnItsDay = false } = days;
  const state = (): RecruitmentPart["state"] => {
    if (!from && !to) return "empty";
    if (missing.length > 0 || stepsToAdd > 0) return "partly";
    // A posting runs through its last day; an ad is out on its own.
    if (to && (to < today || (endsOnItsDay && to === today))) return "over";
    return from && from <= today ? "running" : "ahead";
  };
  return { key, from, to, state: state(), missing, stepsToAdd };
}

export function recruitmentStanding(c: RecruitmentDays, today: string = easternDay()): RecruitmentStanding {
  const professional = c.isProfessionalOccupation ?? false;
  const methods = c.additionalRecruitmentMethods ?? [];
  const missing = (...fields: MissingRecruitmentDay[]) => fields.filter((f) => !c[f]);

  const parts = [
    partOf("jobOrder", { from: c.jobOrderStartDate, to: c.jobOrderEndDate, missing: missing("jobOrderStartDate", "jobOrderEndDate") }, today),
    partOf(
      "sundayAds",
      {
        from: firstOf([c.sundayAdFirstDate, c.sundayAdSecondDate]),
        to: lastOf([c.sundayAdFirstDate, c.sundayAdSecondDate]),
        missing: missing("sundayAdFirstDate", "sundayAdSecondDate"),
        endsOnItsDay: true,
      },
      today,
    ),
    partOf("notice", { from: c.noticeOfFilingStartDate, to: c.noticeOfFilingEndDate, missing: missing("noticeOfFilingStartDate", "noticeOfFilingEndDate") }, today),
    ...(professional
      ? [
          partOf(
            "extraSteps",
            {
              from: firstOf([c.additionalRecruitmentStartDate, ...methods.map(methodFirstDay)]),
              to: lastOf([c.additionalRecruitmentEndDate, ...methods.map(getMethodLatestDate)]),
              missing: [],
              stepsToAdd: isProfessionalRecruitmentComplete(c) ? 0 : ADDITIONAL_STEPS_REQUIRED - additionalStepsTaken(methods),
            },
            today,
          ),
        ]
      : []),
  ];

  const first = getFirstRecruitmentDate(c);
  const complete = isRecruitmentComplete(c);
  const overOn = complete ? getRecruitmentOverDate(c, professional) : undefined;
  const pwd = pwdStepLimitFromCase(c);
  // The window closes by the first step alone, so its last day is known while the later steps still run.
  const filing = calculateFilingWindow({ firstRecruitmentDate: first, lastRecruitmentDate: first, pwdExpirationDate: pwdFilingLimitFromCase(c) });
  const closes = filing?.closes;
  const soonest = getReadyToFileDate(c);
  const opens = complete ? soonest : undefined;

  return {
    parts,
    begun: parts.some((p) => p.state !== "empty"),
    complete,
    overOn,
    over: !!overOn && overOn < today,
    beginBy: pwd.kind === "begin-by" ? pwd.date : undefined,
    finishBy: calculateRecruitmentWindowFromCase(c),
    opens,
    soonest,
    closes,
    closesByWage: filing?.isPwdLimited ?? false,
    noDayToFile: !!opens && !!closes && opens > closes,
  };
}
