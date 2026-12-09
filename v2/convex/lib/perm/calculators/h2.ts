import { addDays, addYears, format } from "date-fns";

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

/** The last day of three years of H-2 status, counted from the first day in it. */
export function h2ThreeYearEnd(firstStatusDay: string): string {
  return format(addDays(addYears(day(firstStatusDay, "firstStatusDay"), H2_LIMIT_YEARS), -1), "yyyy-MM-dd");
}
