import { daysBetween } from "./time";

/**
 * An asylum case's interview, reminded like a court hearing (lib/courtHearings.ts): a day the asylum office set, a
 * reminder each reminder day before it and on its day, to the account alone. The Privacy Policy (Dec 9 2026) names the
 * reminder as the interview date's one use beyond the person's own case page, so a connected calendar gets it only while
 * STEP_DETAILS_OPEN is on (lib/stepDetails.ts).
 */
export const ASYLUM_INTERVIEW_REMINDER_TYPE = "asylum_interview";
export const ASYLUM_INTERVIEW_LABEL = "Asylum interview";

/**
 * Settings' own switch for the interview's reminder. Until it was split out, the court hearings' switch covered both, so
 * an account that never set this one keeps the choice it made there. Undefined means on, like every deadline switch.
 */
export function asylumReminderChoice(
  p: { emailDeadlineReminderAsylum?: boolean; emailDeadlineReminderCourt?: boolean } | null | undefined,
): boolean | undefined {
  return p?.emailDeadlineReminderAsylum ?? p?.emailDeadlineReminderCourt;
}

/** Days until the interview when today is one of its reminder days (or the day itself); null otherwise, or after it. */
export function asylumInterviewReminderDue(
  c: { caseBasis?: string | null; asylumInterviewDate?: string | null; asylumDecisionDate?: string | null },
  today: string,
  reminderDays: readonly number[],
): number | null {
  if (c.caseBasis !== "asylum" || !c.asylumInterviewDate || c.asylumDecisionDate) return null;
  const daysUntil = daysBetween(today, c.asylumInterviewDate);
  if (Number.isNaN(daysUntil) || daysUntil < 0) return null;
  return new Set([0, ...reminderDays.map(Number)]).has(daysUntil) ? daysUntil : null;
}
