/**
 * What recruitment puts on a road: the names of its own days, the day its last step ends, and the days the PERM can be
 * filed until it is. The days worked out are the recruitment rules' (../perm/recruitment/standing.ts). Pure, so the
 * road (./caseRoadView.ts), the timeline, the calendar, the home and the Monday email say the same ones.
 */
import { eta9089Filed, type FiledInput } from "../perm/filed";
import { AD_OF_FIELD, otherAdName, shortAdName, type AdChoices } from "../perm/recruitment/adChoices";
import { getFirstRecruitmentStepForPwd, methodFirstDay } from "../perm/dates/pwdValidity";
import { OWN_CASE_DEADLINE_LABELS } from "../perm/deadlines/ownCaseWords";
import { recruitmentDaysOf, recruitmentStanding } from "../perm/recruitment/standing";
import { recruitmentStep, stepInSentence } from "../perm/recruitment/steps";

/** Each true of a day still ahead as of one gone by: a step is often typed in before it runs. */
export const RECRUITMENT_DAY_LABELS = {
  jobOrderStartDate: "First day of the job order",
  jobOrderEndDate: "Last day of the job order",
  sundayAdFirstDate: "First Sunday ad",
  sundayAdSecondDate: "Second Sunday ad",
  noticeOfFilingStartDate: "First day of the notice of filing",
  noticeOfFilingEndDate: "Last day of the notice of filing",
} as const;

export function recruitmentDayLabel(field: keyof typeof RECRUITMENT_DAY_LABELS, c: AdChoices): string {
  const ad = AD_OF_FIELD[field];
  const name = ad && otherAdName(ad, c);
  return name ? shortAdName(name) : RECRUITMENT_DAY_LABELS[field];
}

/** The day recruitment began, as DOL's form counts it: it lists every step's days except the notice's. */
export const recruitmentBegan = (c: object): string | null => getFirstRecruitmentStepForPwd(recruitmentDaysOf(c as Record<string, unknown>)) ?? null;

const standingOf = (c: object) => recruitmentStanding(recruitmentDaysOf(c as Record<string, unknown>));

/** A degree job's extra steps, each on the day it began, and the day the last of them ends when that's later. */
export function extraStepEvents(c: object): { label: string; date: string }[] {
  const days = recruitmentDaysOf(c as Record<string, unknown>);
  const part = standingOf(c).parts.find((p) => p.key === "extraSteps");
  if (!part) return [];
  const began = (days.additionalRecruitmentMethods ?? []).flatMap((m) => {
    const [step, date] = [recruitmentStep(m.method), methodFirstDay(m)];
    return step && date ? [{ label: `Extra step: ${stepInSentence(step)}`, date }] : [];
  });
  const ends = part.to && began.every((e) => e.date < part.to!) ? [{ label: "Last day of the extra steps", date: part.to }] : [];
  return [...began, ...ends];
}

/** Every day is in and the last step hasn't ended yet: recruitment is still under way, whatever the stage says. */
export function recruitmentStillRunning(c: object): boolean {
  const { complete, over } = standingOf(c);
  return complete && !over;
}

/** The day the last step ends, once every day is in; else the one saved on the case (an import can hold only that). */
export function recruitmentEndEvents(c: object): { label: string; date: string }[] {
  const end = standingOf(c).overOn ?? (c as { recruitmentEndDate?: unknown }).recruitmentEndDate;
  return typeof end === "string" && end !== "" ? [{ label: "Last day of recruitment", date: end }] : [];
}

/** The first day the PERM can be filed, once every recruitment day is in; the soonest it could be by the ones in so far;
 *  and the last, from the first step on. Null once it's filed, before recruitment begins, and while the days leave none. */
export function permFilingDays(c: object): { opens?: string; soonest?: string; closes?: string } | null {
  if (eta9089Filed(c as FiledInput)) return null;
  const { opens, soonest, closes } = standingOf(c);
  // A day still missing only moves the first one later, so these leave none already.
  const none = !!soonest && !!closes && soonest > closes;
  return none || (!soonest && !closes) ? null : { opens, soonest, closes };
}

export function permFilingEvents(c: object): { label: string; date: string }[] {
  const days = permFilingDays(c);
  return [
    ...(days?.opens ? [{ label: OWN_CASE_DEADLINE_LABELS.filing_window_opens, date: days.opens }] : []),
    ...(days?.closes ? [{ label: OWN_CASE_DEADLINE_LABELS.filing_window_closes, date: days.closes }] : []),
  ];
}
