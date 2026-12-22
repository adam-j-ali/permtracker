/**
 * What PERM cases whose recruiting began in the same month went on to do, for one line on a case's recruitment step.
 * The rows are the search's own list (`recruitment-months`, scripts/build_recruitment.py). A month still being decided
 * isn't in it, so a case recruiting now reads the newest year of its own calendar month, named as such.
 */
import { formatInt, formatShareOf } from "@convex/lib/format";
import { monthYear } from "@convex/lib/months";

/** The list, newest first; it holds one row a month, so one page is all of it. */
export const RECRUITMENT_MONTHS_URL = "/api/search?view=records&programs=recruitment-months&per=100";

export interface RecruitmentMonth {
  month: string;
  cases: number;
  certified: number;
  denied: number;
  to_filing_p50: number | null;
}

export function sameMonthLine(began: string | null | undefined, rows: readonly RecruitmentMonth[]): string | null {
  const month = /^\d{4}-\d{2}/.exec(began ?? "")?.[0];
  if (!month) return null;
  const same = rows.filter((r) => r.month.slice(5) === month.slice(5)).sort((a, b) => b.month.localeCompare(a.month));
  const row = same.find((r) => r.month === month) ?? same[0];
  if (!row || row.to_filing_p50 === null) return null;
  const decided = row.certified + row.denied;
  const rate = decided > 0 ? ` DOL certified ${formatShareOf(row.certified, decided)} of the ones it decided.` : "";
  const lead =
    row.month === month
      ? `Of the ${formatInt(row.cases)} PERM cases that also began recruiting in ${monthYear(month)}`
      : `DOL hasn't decided enough cases that began recruiting in ${monthYear(month)}. Of the ${formatInt(row.cases)} that began in ${monthYear(row.month)}`;
  return `${lead}, half filed within ${formatInt(row.to_filing_p50)} days of the first step.${rate}`;
}
