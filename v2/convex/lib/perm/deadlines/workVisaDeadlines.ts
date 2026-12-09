/**
 * An H-1B or H-2 case's dates ahead: when each filing may go in, the windows that close, the stay's end and the limit
 * on time in status. Every day comes from the regulations' rules in calculators/h1b.ts and h2.ts; this only decides
 * which apply to the case as it stands.
 *
 * A filing's opening stays listed until the filing is made, even once it has passed (the window is open then). A day
 * with nothing that marks it done (the stay's end, the recruitment report, the limit) stays listed until it passes.
 *
 * The central deadline list (extractActiveDeadlines) reads this for an H-1B or H-2 case, so the dashboard, both
 * calendars, the reminders and the weekly summary list these dates by these names.
 */

import { daysBetween } from "../../time";
import { calendarDay, extensionFilingOpens, h1bPetitionFilingOpens, lcaFilingOpens, sixYearEnd } from "../calculators/h1b";
import { h2aApplicationDue, h2aJobOrderWindow, h2bApplicationWindow, h2ThreeYearEnd } from "../calculators/h2";
import { caseTypeOf, type CaseType, type WorkVisaTextField } from "../workVisa";

export const WORK_VISA_DEADLINE_TYPES = [
  "lca_filing_opens",
  "h1b_petition_filing_opens",
  "h1b_extension_filing_opens",
  "h1b_stay_ends",
  "h1b_six_years_end",
  "h2_job_order_opens",
  "h2_job_order_closes",
  "h2_application_opens",
  "h2_application_closes",
  "h2a_application_due",
  "h2_recruitment_report_due",
  "h2_three_years_end",
] as const;
export type WorkVisaDeadlineType = (typeof WORK_VISA_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the case page, the dashboard, the calendars and the reminders. */
export const WORK_VISA_DEADLINE_LABELS: Record<WorkVisaDeadlineType, string> = {
  lca_filing_opens: "LCA filing opens",
  h1b_petition_filing_opens: "H-1B petition filing opens",
  h1b_extension_filing_opens: "H-1B extension filing opens",
  h1b_stay_ends: "H-1B stay ends",
  h1b_six_years_end: "Six years in H-1B end",
  h2_job_order_opens: "H-2A job order window opens",
  h2_job_order_closes: "H-2A job order window closes",
  h2_application_opens: "H-2B application window opens",
  h2_application_closes: "H-2B application window closes",
  h2a_application_due: "H-2A application due",
  h2_recruitment_report_due: "Recruitment report due",
  h2_three_years_end: "Three years in H-2 end",
};

/**
 * The days a filing may first go in. Each is a day to act from, never one a person can miss: once it has passed the
 * window is open, so no list shows it as late and no reminder is sent for it (as with the ETA 9089 window's opening).
 */
export const WORK_VISA_OPENINGS: ReadonlySet<WorkVisaDeadlineType> = new Set<WorkVisaDeadlineType>([
  "lca_filing_opens",
  "h1b_petition_filing_opens",
  "h1b_extension_filing_opens",
  "h2_job_order_opens",
  "h2_application_opens",
]);

/** Whether a deadline type is one of an H-1B or H-2 case's. */
export function isWorkVisaDeadlineType(type: string): type is WorkVisaDeadlineType {
  return (WORK_VISA_DEADLINE_TYPES as readonly string[]).includes(type);
}

export interface WorkVisaDeadline {
  type: WorkVisaDeadlineType;
  label: string;
  /** YYYY-MM-DD */
  date: string;
  /** Days from today; negative once it has passed. */
  daysUntil: number;
}

export type WorkVisaDeadlineCase = Partial<Record<WorkVisaTextField, string | null>> & {
  caseType?: CaseType | null;
  h1bRecapturedDays?: number | null;
};

/** A rule's answer, or nothing while a date it needs is missing or isn't a real day. */
function ruled<T>(rule: () => T): T | null {
  try {
    return rule();
  } catch {
    return null;
  }
}

/** The dates ahead for an H-1B or H-2 case, soonest first; none for a green card case. */
export function workVisaDeadlines(c: WorkVisaDeadlineCase, today: string): WorkVisaDeadline[] {
  const kind = caseTypeOf({ caseType: c.caseType ?? undefined });
  const out: WorkVisaDeadline[] = [];
  const put = (type: WorkVisaDeadlineType, date: string | null, keep: boolean) => {
    if (date && keep) out.push({ type, label: WORK_VISA_DEADLINE_LABELS[type], date, daysUntil: daysBetween(today, date) });
  };
  const notPast = (date: string | null) => !!date && date >= today;
  /** A day the case holds as it is, once it's a real day. */
  const held = (date: string | null | undefined, field: string) => (date ? ruled(() => (calendarDay(date, field), date)) : null);

  if (kind === "h1b") {
    const lcaStart = c.lcaStartDate;
    const start = c.h1bStartDate;
    const end = c.h1bEndDate;
    const first = c.h1bFirstStatusDate;
    put("lca_filing_opens", lcaStart ? ruled(() => lcaFilingOpens(lcaStart)) : null, !c.lcaFilingDate);
    put("h1b_petition_filing_opens", start ? ruled(() => h1bPetitionFilingOpens(start)) : null, !c.h1bFilingDate);
    const endDay = held(end, "h1bEndDate");
    put("h1b_extension_filing_opens", end ? ruled(() => extensionFilingOpens(end)) : null, notPast(endDay));
    put("h1b_stay_ends", endDay, notPast(endDay));
    const sixYears = first ? ruled(() => sixYearEnd({ firstStatusDay: first, recapturedDays: c.h1bRecapturedDays ?? 0 })) : null;
    put("h1b_six_years_end", sixYears, notPast(sixYears));
  } else if (kind === "h2a" || kind === "h2b") {
    const need = c.h2DateOfNeed;
    if (kind === "h2a") {
      const jobOrder = need ? ruled(() => h2aJobOrderWindow(need)) : null;
      put("h2_job_order_opens", jobOrder?.opens ?? null, !c.h2JobOrderDate);
      put("h2_job_order_closes", jobOrder?.closes ?? null, !c.h2JobOrderDate);
      put("h2a_application_due", need ? ruled(() => h2aApplicationDue(need)) : null, !c.h2ApplicationDate);
    } else {
      const window = need ? ruled(() => h2bApplicationWindow(need)) : null;
      put("h2_application_opens", window?.opens ?? null, !c.h2ApplicationDate);
      put("h2_application_closes", window?.closes ?? null, !c.h2ApplicationDate);
    }
    const report = held(c.h2RecruitmentReportDue, "h2RecruitmentReportDue");
    put("h2_recruitment_report_due", report, notPast(report));
    const first = c.h2FirstStatusDate;
    const threeYears = first ? ruled(() => h2ThreeYearEnd(first)) : null;
    put("h2_three_years_end", threeYears, notPast(threeYears));
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}
