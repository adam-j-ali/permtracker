import { addDays, addYears, format } from "date-fns";

import { addBusinessDays } from "../dates/businessDays";
import { calendarDay } from "./h1b";

/**
 * H-2A and H-2B dates for a tracked case: when the job order and the application may go to DOL, and the three-year
 * limit. Read from the regulations themselves on Dec 9 2026 (eCFR, Titles 8 and 20 as current on Dec 7 2026). The
 * recruitment report's due day is set by DOL in its Notice of Acceptance (20 CFR 655.48(a), 655.156(a)), so a case
 * records that date as given and nothing here computes it. Counting follows h1b.ts: a period includes its first day.
 */

/** 20 CFR 655.15(b): "no more than 90 calendar days and no less than 75 calendar days before the employer's date of need". */
export const H2B_APPLICATION_OPENS_DAYS = 90;
export const H2B_APPLICATION_CLOSES_DAYS = 75;
/** 20 CFR 655.121(b): "no more than 75 calendar days and no fewer than 60 calendar days before the employer's first date of need". */
export const H2A_JOB_ORDER_OPENS_DAYS = 75;
export const H2A_JOB_ORDER_CLOSES_DAYS = 60;
/** 20 CFR 655.130(b): "no less than 45 calendar days before the employer's first date of need". */
export const H2A_APPLICATION_DAYS = 45;
/** 20 CFR 655.31(b)(2), an H-2B application: the answer goes in "within 10 business days from the date of the Notice of Deficiency". */
export const H2B_DEFICIENCY_BUSINESS_DAYS = 10;
/** 20 CFR 655.141(b)(2), an H-2A application: "within 5 business days from date of receipt". */
export const H2A_DEFICIENCY_BUSINESS_DAYS = 5;
/** 20 CFR 655.142(a): an H-2A application is "deemed abandoned" with no modified one "within 12 calendar days after the NOD was issued". */
export const H2A_ABANDONED_DAYS = 12;
/**
 * An appeal of DOL's decision on the application. H-2A, 20 CFR 655.171(a)(1): the request "must be received by the
 * Chief ALJ, and the CO who issued the decision, within 10 business days from the date of the CO's decision". H-2B,
 * 20 CFR 655.61(a)(1): it "must be sent to the BALCA, with a copy simultaneously sent to the CO who issued the
 * determination, within 10 business days from the date of determination". Both count from the letter's own date.
 */
export const H2_APPEAL_BUSINESS_DAYS = 10;
/**
 * A CW-1 application, 20 CFR 655.420(b)(1): it "must be filed no more than 120 calendar days before the employer's date
 * of need", with no last day. (b)(2): to extend a CW-1 worker's employment, "no more than 180 calendar days before the
 * date on which the CW-1 status expires". Its notice of deficiency is answered "within 10 business days from the date
 * of the NOD" (655.431(b)(2)), as an H-2B's, and its appeal "must be received by BALCA, and the CO who issued the
 * determination, within 10 business days from the date of the determination" (655.461(a)(1)), as an H-2A's.
 */
export const CW1_APPLICATION_OPENS_DAYS = 120;
export const CW1_EXTENSION_OPENS_DAYS = 180;
/**
 * 8 CFR 214.2(w)(7)(v): no violation of status "during the 30-day period immediately following the date on which the
 * CW-1 worker's employment terminated if a nonfrivolous petition for new employment is filed" within it.
 */
export const CW1_GRACE_DAYS = 30;
/** 8 CFR 214.2(h)(5)(viii)(C), (h)(6)(vii)(B): "held H-2A or H-2B status for a total of 3 years". */
export const H2_LIMIT_YEARS = 3;
/** The same rules: "remain outside the United States for an uninterrupted period of at least 60 days". */
export const H2_ABSENCE_DAYS = 60;

export interface H2FilingWindow {
  /** The first day a filing may go in. */
  opens: string;
  /** The last day it may go in. */
  closes: string;
}

const day = calendarDay;
const before = (need: string, days: number, field: string) => format(addDays(day(need, field), -days), "yyyy-MM-dd");

/** The H-2B application's window for a date of need. */
export function h2bApplicationWindow(dateOfNeed: string): H2FilingWindow {
  return { opens: before(dateOfNeed, H2B_APPLICATION_OPENS_DAYS, "dateOfNeed"), closes: before(dateOfNeed, H2B_APPLICATION_CLOSES_DAYS, "dateOfNeed") };
}

/** The H-2A job order's window for a first date of need. */
export function h2aJobOrderWindow(firstDateOfNeed: string): H2FilingWindow {
  return { opens: before(firstDateOfNeed, H2A_JOB_ORDER_OPENS_DAYS, "firstDateOfNeed"), closes: before(firstDateOfNeed, H2A_JOB_ORDER_CLOSES_DAYS, "firstDateOfNeed") };
}

/** The last day the H-2A application may go in for a first date of need. */
export function h2aApplicationDue(firstDateOfNeed: string): string {
  return before(firstDateOfNeed, H2A_APPLICATION_DAYS, "firstDateOfNeed");
}

/** The last day to answer DOL's notice of deficiency: counted from the notice's date for an H-2B or a CW-1, from the day it came for an H-2A. */
export function h2DeficiencyResponseDue(kind: "h2a" | "h2b" | "cw1", notice: string): string {
  return addBusinessDays(format(day(notice, "h2DeficiencyDate"), "yyyy-MM-dd"), kind === "h2a" ? H2A_DEFICIENCY_BUSINESS_DAYS : H2B_DEFICIENCY_BUSINESS_DAYS);
}

/** The last day to appeal DOL's decision on an H-2A or H-2B application, from the decision's date. */
export function h2AppealDue(decision: string): string {
  return addBusinessDays(format(day(decision, "h2DenialDate"), "yyyy-MM-dd"), H2_APPEAL_BUSINESS_DAYS);
}

/** The first day a CW-1 application may go in for a date of need. */
export function cw1ApplicationOpens(dateOfNeed: string): string {
  return before(dateOfNeed, CW1_APPLICATION_OPENS_DAYS, "dateOfNeed");
}

/** The last day for a new employer's petition after a CW-1 job ends: 30 days, or the job's own end on the case if sooner. */
export function cw1GraceEnd(jobEnded: string, validityEnd: string): string {
  const thirty = format(addDays(day(jobEnded, "jobEnded"), CW1_GRACE_DAYS), "yyyy-MM-dd");
  const end = format(day(validityEnd, "validityEnd"), "yyyy-MM-dd");
  return thirty <= end ? thirty : end;
}

/** The last day of three years of H-2 status, counted from the first day in it. */
export function h2ThreeYearEnd(firstStatusDay: string): string {
  return format(addDays(addYears(day(firstStatusDay, "firstStatusDay"), H2_LIMIT_YEARS), -1), "yyyy-MM-dd");
}
