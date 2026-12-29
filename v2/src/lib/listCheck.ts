/**
 * A firm's own case list, checked in the browser: each case's next deadline, and any date that breaks a rule. The rows
 * are the importer's (parseCaseImportFile), and every date and rule is the one a saved case gets: the filled wage
 * expiration, the recruitment windows, the case card's next deadline and the form's own rules. A list checked here and
 * then imported reads the same in the app. Nothing is sent anywhere.
 */

import { projectCaseForCard } from "@convex/lib/caseListHelpers";
import { calculateDerivedDates, resolvePwdExpirationDate } from "@convex/lib/derivedCalculations";
import { addsRefusals } from "@convex/lib/fillGuard";
import { mapToValidatorFormat, validateCase, type CamelCaseFields } from "@convex/lib/perm";
import { daysBetween } from "@convex/lib/time";

import type { ImportResult } from "./import";

/** A deadline this many days ahead or fewer is one to look at now. */
const SOON_DAYS = 30;

/** Where a case's next date stands. The words above a list and the colour beside each row both read this. */
export type DateStanding = "passed" | "soon" | "later";

const standingOf = (days: number): DateStanding => (days < 0 ? "passed" : days <= SOON_DAYS ? "soon" : "later");

export interface CheckedCase {
  /** The case's place among the rows read, from 0. */
  row: number;
  employer: string;
  job: string;
  next: { label: string; date: string; days: number; standing: DateStanding } | null;
  /** Each rule a date breaks, in the form's own words. */
  breaks: string[];
}

export interface ListCheck {
  /** Overdue first, then the soonest; a case with nothing ahead comes last. */
  cases: CheckedCase[];
  overdue: number;
  soon: number;
  broken: number;
}

type CardCase = Parameters<typeof projectCaseForCard>[0];
type Dated = Parameters<typeof calculateDerivedDates>[0];

const text = (v: unknown): string => (typeof v === "string" ? v : "");

function checkCase(given: ImportResult["valid"][number], row: number, today: string): CheckedCase {
  const typed: Record<string, unknown> = { ...given, isProfessionalOccupation: given.isProfessionalOccupation === true };
  // The expiration a save would fill in, and only where it breaks no rule of its own (convex/cases.ts).
  const filled = { pwdExpirationDate: resolvePwdExpirationDate(text(typed.pwdDeterminationDate), text(typed.pwdExpirationDate)) };
  const c = filled.pwdExpirationDate && !addsRefusals(typed, filled, today) ? { ...typed, ...filled } : typed;
  const windows = Object.fromEntries(Object.entries(calculateDerivedDates(c as unknown as Dated)).map(([field, day]) => [field, day ?? undefined]));
  const whole = { ...c, ...windows };
  const card = projectCaseForCard({ ...whole, _id: `row-${row}` } as unknown as CardCase, today);
  const { errors } = validateCase(mapToValidatorFormat(whole as CamelCaseFields), { today });
  const days = card.nextDeadline ? daysBetween(today, card.nextDeadline) : 0;
  return {
    row,
    employer: text(given.employerName),
    job: text(given.positionTitle),
    next:
      card.nextDeadline && card.nextDeadlineLabel
        ? { label: card.nextDeadlineLabel, date: card.nextDeadline, days, standing: standingOf(days) }
        : null,
    breaks: [...new Set(errors.map((e) => e.message))],
  };
}

export function checkCaseList(valid: ImportResult["valid"], today: string): ListCheck {
  const cases = valid.map((c, row) => checkCase(c, row, today));
  const days = (c: CheckedCase) => c.next?.days ?? Number.MAX_SAFE_INTEGER;
  const standing = (at: DateStanding) => cases.filter((c) => c.next?.standing === at).length;
  return {
    cases: [...cases].sort((a, b) => days(a) - days(b) || b.breaks.length - a.breaks.length),
    overdue: standing("passed"),
    soon: standing("soon"),
    broken: cases.filter((c) => c.breaks.length > 0).length,
  };
}

const cases = (n: number) => `${n} ${n === 1 ? "case has" : "cases have"}`;

/** The answer in words: what's late, what's coming, and what breaks a rule. */
export function listCheckWords({ cases: all, overdue, soon, broken }: ListCheck): string {
  return [
    `We read ${all.length} ${all.length === 1 ? "case" : "cases"}.`,
    ...(overdue ? [`${cases(overdue)} a deadline that has passed.`] : []),
    soon ? `${cases(soon)} a date coming up in the next ${SOON_DAYS} days.` : `Nothing is due in the next ${SOON_DAYS} days.`,
    broken ? `${cases(broken)} a date that breaks a PERM rule.` : "No date breaks a PERM rule.",
  ].join(" ");
}
