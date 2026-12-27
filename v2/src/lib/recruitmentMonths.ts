/**
 * What PERM cases whose recruiting began in the same month went on to do, for one line on a case's recruitment step.
 * The rows are the search's own list (`recruitment-months`, scripts/build_recruitment.py). A month still being decided
 * isn't in it, so a case recruiting now reads the closest year of its own calendar month, named as such.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { monthYear } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/** The list, newest first; it holds one row a month, so one page is all of it. */
export const RECRUITMENT_MONTHS_URL = "/api/search?view=records&programs=recruitment-months&per=100";

export interface RecruitmentMonth {
  month: string;
  cases: number;
  certified: number;
  denied: number;
  to_filing_p50: number | null;
}

/** The month a case's recruiting is set beside: its own, else the closest year of the same calendar month. */
export function monthBeside(month: string, ready: readonly string[]): string | null {
  const apart = (m: string) => Math.abs(daysBetween(`${month}-01`, `${m}-01`));
  return ready.filter((m) => m.slice(5) === month.slice(5)).sort((a, b) => apart(a) - apart(b))[0] ?? null;
}

/** Why another year's month stands in for the case's own; null when it's the case's own. */
export const otherYearWords = (month: string, beside: string): string | null =>
  month === beside ? null : `DOL's file has no finished count for ${monthYear(month)}, so this is the closest ${monthYear(month)!.split(" ")[0]}.`;

/** How that month went: how soon its cases were filed, and how DOL decided them. */
export function sameMonthWords(began: string | null | undefined, rows: readonly RecruitmentMonth[]): { filed: string; certified: string | null } | null {
  const month = /^\d{4}-\d{2}/.exec(began ?? "")?.[0];
  const beside = month ? monthBeside(month, rows.map((r) => r.month)) : null;
  const row = rows.find((r) => r.month === beside);
  if (!month || !row || row.to_filing_p50 === null) return null;
  const decided = row.certified + row.denied;
  const cases = `Of the ${formatInt(row.cases)} PERM cases that ${row.month === month ? "also " : ""}began recruiting in ${monthYear(row.month)}`;
  return {
    filed: [`${cases}, half were filed within ${formatInt(row.to_filing_p50)} days of the first step.`, otherYearWords(month, row.month)].filter(Boolean).join(" "),
    certified: decided > 0 ? `DOL certified ${formatShareOf(row.certified, decided)} of the ones it decided.` : null,
  };
}
