import { addDays, addMonths, differenceInCalendarDays, format, isValid, parseISO } from "date-fns";

import { addBusinessDays } from "../dates/businessDays";

/**
 * Dates people on F-1 and H-1B ask about, each from the regulation as eCFR printed it on Oct 28 2026 (the STEM OPT
 * reports and full-time CPT, at the end, read Dec 14 2026):
 *
 *  - Cap-gap, 8 CFR 214.2(f)(5)(vii)(A): the status, and any post-completion or STEM OPT work authorization, of an
 *    F-1 student named in a timely filed, nonfrivolous H-1B cap petition asking for a change of status "will be
 *    automatically extended until April 1 of the fiscal year for which such H-1B status is being requested or until
 *    the validity start date of the approved petition, whichever is earlier" (April 1 since the H-1B modernization
 *    rule, 89 FR 103054, effective Jan 17 2025; it was October 1 before). It ends at once if the petition or the change of status is
 *    rejected, denied, revoked or withdrawn, (vii)(B).
 *  - OPT unemployment, 8 CFR 214.2(f)(10)(ii)(E): no more than 90 days in all during post-completion OPT; 150 in all
 *    once a 24-month STEM extension is granted, the first OPT period included.
 *  - The 240-day rule, 8 CFR 274a.12(b)(20): an H-1B (and the other listed classes) whose stay has expired, with an
 *    extension timely filed, may keep working for the same employer "for a period not to exceed 240 days beginning
 *    on the date of the expiration of the authorized period of stay", ending early on a denial.
 *
 * Arithmetic only. Whether a petition was timely, nonfrivolous, or the employer the same is a finding.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const iso = (d: Date) => format(d, "yyyy-MM-dd");

function day(name: string, v: string): Date {
  const d = parseISO(v);
  if (!DATE_RE.test(v) || !isValid(d) || iso(d) !== v) throw new Error(`${name}: expected a real date as YYYY-MM-DD, got ${JSON.stringify(v)}`);
  return d;
}

/** The federal fiscal year a day falls in: October to September, named by the year it ends. */
export function fiscalYearOfDay(isoDay: string): number {
  const d = day("isoDay", isoDay);
  return d.getFullYear() + (d.getMonth() >= 9 ? 1 : 0);
}

export interface CapGapInput {
  /** The H-1B start date the petition asks for (usually October 1). */
  requestedStart: string;
  /** The approved petition's validity start date, once approved. */
  approvedStart?: string;
  /** The day the petition was filed. */
  filed: string;
  /** The last day of the OPT work authorization (the EAD's end, or the STEM extension's). */
  optEnds: string;
}

export interface CapGapResult {
  fiscalYear: number;
  /** April 1 of that fiscal year. */
  aprilFirst: string;
  /** The day the extension runs until: April 1, or the approved start if earlier. */
  until: string;
  byApproval: boolean;
  /** The OPT was still valid on the day the petition was filed, so there is work authorization to extend. */
  optValidAtFiling: boolean;
  /** The OPT ends before the H-1B starts: the gap the rule exists for. */
  gap: boolean;
}

export function calculateCapGap(input: CapGapInput): CapGapResult {
  const fiscalYear = fiscalYearOfDay(input.requestedStart);
  day("filed", input.filed);
  day("optEnds", input.optEnds);
  if (input.approvedStart) day("approvedStart", input.approvedStart);
  const aprilFirst = `${fiscalYear}-04-01`;
  const byApproval = Boolean(input.approvedStart && input.approvedStart < aprilFirst);
  const until = byApproval ? input.approvedStart! : aprilFirst;
  return {
    fiscalYear,
    aprilFirst,
    until,
    byApproval,
    optValidAtFiling: input.filed <= input.optEnds,
    gap: input.optEnds < (input.approvedStart ?? input.requestedStart),
  };
}

export const OPT_UNEMPLOYMENT_DAYS = 90;
export const STEM_OPT_UNEMPLOYMENT_DAYS = 150;

export interface OptUnemploymentInput {
  /** A 24-month STEM extension has been granted. */
  stem: boolean;
  /** Days of unemployment already counted before the current stretch. */
  usedBefore: number;
  /** The first day of the current stretch without work, if there is one. */
  unemployedSince?: string;
  today: string;
}

export interface OptUnemploymentResult {
  limit: number;
  /** Days counted so far, the current stretch through today included. */
  used: number;
  left: number;
  /** The day the limit is reached if the current stretch goes on: the last day still inside it. */
  lastDay: string | null;
  over: boolean;
}

export function calculateOptUnemployment(input: OptUnemploymentInput): OptUnemploymentResult {
  const limit = input.stem ? STEM_OPT_UNEMPLOYMENT_DAYS : OPT_UNEMPLOYMENT_DAYS;
  const before = Math.max(0, Math.floor(input.usedBefore));
  const today = day("today", input.today);
  let current = 0;
  let lastDay: string | null = null;
  if (input.unemployedSince) {
    const since = day("unemployedSince", input.unemployedSince);
    // Every day without work counts, the first one and today included.
    current = Math.max(0, differenceInCalendarDays(today, since) + 1);
    // With the limit already used before this stretch, no day of it is inside: there's no last day to name.
    lastDay = before < limit ? iso(addDays(since, limit - before - 1)) : null;
  }
  const used = before + current;
  return { limit, used, left: Math.max(0, limit - used), lastDay, over: used > limit };
}

/** A job held on OPT: its first day, and its last when it has ended. */
export interface OptJob {
  start: string;
  end?: string;
}

export interface OptJobDaysInput {
  /** The first day of OPT: the start date on the EAD. */
  optStart: string;
  /** The last day of OPT (the EAD's end, or the STEM extension's), when known. The count stops there. */
  optEnd?: string;
  /** A 24-month STEM extension has been granted. */
  stem: boolean;
  jobs: readonly OptJob[];
  today: string;
  /**
   * Days without a job already counted that the dates here don't show: on a STEM extension counted from its own start,
   * every day used on the first OPT (the 150 include them); or the days between earlier jobs. None when left out.
   */
  usedBefore?: number;
}

export interface OptJobDaysResult {
  limit: number;
  /** Days without a job from the OPT start through today (or the OPT's end), both counted, with `usedBefore` added. */
  used: number;
  left: number;
  over: boolean;
  /** The last day counted, or null before the OPT starts. */
  countedThrough: string | null;
  /** A job covers today. */
  workingNow: boolean;
  /** Without work from today on, the day the count reaches the limit; null while working, past it, or after the OPT. */
  lastDay: string | null;
  /** The first day past the limit, once the count went over. */
  firstDayOver: string | null;
}

/**
 * OPT unemployment counted from the job dates, the way SEVIS counts it (SEVIS Help Hub, "Unemployment Counter", last
 * updated July 27 2026): look back to the OPT start date and count each day without an employer. Every day counts,
 * weekends included (SEVP Policy Guidance 1004-03, 7.1.6), against the 90 or 150 of 8 CFR 214.2(f)(10)(ii)(E).
 * A STEM extension starts the day after the first OPT ends (214.2(f)(11)(iii)(A)), so the two read as one period.
 */
export function optUnemploymentFromJobs(input: OptJobDaysInput): OptJobDaysResult {
  const limit = input.stem ? STEM_OPT_UNEMPLOYMENT_DAYS : OPT_UNEMPLOYMENT_DAYS;
  const start = day("optStart", input.optStart);
  const today = day("today", input.today);
  const end = input.optEnd ? day("optEnd", input.optEnd) : null;
  const jobs = input.jobs.map((j, i) => {
    const s = day(`job ${i + 1} start`, j.start);
    const e = j.end ? day(`job ${i + 1} end`, j.end) : null;
    if (e && e < s) throw new Error(`job ${i + 1}: its last day comes before its first`);
    return { s, e };
  });
  const worked = (d: Date) => jobs.some((j) => d >= j.s && (j.e === null || d <= j.e));

  const through = end && end < today ? end : today;
  let used = Math.max(0, Math.floor(input.usedBefore ?? 0));
  let firstDayOver: string | null = null;
  // At most a few years of days: walking them is clearer than merging intervals, and as exact.
  for (let d = start; d <= through; d = addDays(d, 1)) {
    if (worked(d)) continue;
    used += 1;
    if (used === limit + 1) firstDayOver = iso(d);
  }

  const counting = start <= through;
  const workingNow = counting && worked(through) && through.getTime() === today.getTime();
  const left = Math.max(0, limit - used);
  const stillRunning = counting && through.getTime() === today.getTime();
  const reachedOn = addDays(today, left);
  const lastDay = stillRunning && !workingNow && used <= limit && (!end || reachedOn <= end) ? iso(reachedOn) : null;
  return {
    limit,
    used,
    left,
    over: used > limit,
    countedThrough: counting ? iso(through) : null,
    workingNow,
    lastDay,
    firstDayOver,
  };
}

export const EXTENSION_PENDING_DAYS = 240;

export interface PendingExtensionResult {
  /** The last day of the 240, counting the I-94's end date as the first (the reading that ends earliest). */
  lastDay: string;
  /** The same count starting the day after the I-94 ends: one day later. */
  lastDayCountingFromNext: string;
  /** The extension was filed on or before the I-94's end: timely, as the rule needs. */
  filedInTime: boolean;
}

export function calculatePendingExtension(input: { i94Ends: string; extensionFiled: string }): PendingExtensionResult {
  const end = day("i94Ends", input.i94Ends);
  day("extensionFiled", input.extensionFiled);
  return {
    lastDay: iso(addDays(end, EXTENSION_PENDING_DAYS - 1)),
    lastDayCountingFromNext: iso(addDays(end, EXTENSION_PENDING_DAYS)),
    filedInTime: input.extensionFiled <= input.i94Ends,
  };
}

/**
 * The STEM OPT extension's reports and their due days, from the extension's first and last day. Sources read Monday,
 * December 14 2026:
 *  - 8 CFR 214.2(f)(12)(ii)(B) (eCFR, title 8 up to date as of December 10 2026): "The student must complete a
 *    validation report ... every six months. The requirement for validation reporting starts on the date the 24-month
 *    OPT extension begins and ends when the student's F-1 status expires or the 24-month OPT extension concludes,
 *    whichever is first. The validation report is due to the student's DSO within 10 business days of each reporting
 *    date."
 *  - 8 CFR 214.2(f)(10)(ii)(C)(9)(i): "an initial evaluation within 12 months of the approved starting date on the
 *    employment authorization document ... and a concluding evaluation. The student is responsible for ensuring the DSO
 *    receives his or her 12-month evaluation and final evaluation no later than 10 days following the conclusion of the
 *    reporting period or conclusion of his or her practical training opportunity, respectively."
 *  - ICE's Study in the States, SEVIS Help Hub, "F-1 STEM Optional Practical Training (OPT)" (last updated July 27
 *    2026): validation reports due 6, 12, 18 and 24 months "after the start of STEM OPT Extension"; self-evaluations
 *    "within 10 days of the 12- and 24-month marks of the start date", and "within 10 days of ending each employment"
 *    when a job ends first.
 *
 * Business days skip weekends and federal holidays (addBusinessDays). The 12-month evaluation has two readings a day
 * apart: the regulation counts 10 days from the end of the first 12 months (the day before the 12-month mark), ICE's
 * page from the mark itself. The earlier is given, so the day shown is never late. The final evaluation is due 10 days
 * after the training's last day, the extension's end unless the job ends first.
 */
export const STEM_VALIDATION_MONTHS = [6, 12, 18, 24] as const;
export const STEM_VALIDATION_BUSINESS_DAYS = 10;
export const STEM_EVALUATION_DAYS = 10;

export interface StemOptReport {
  kind: "validation" | "evaluation";
  /** 6, 12, 18 or 24 for a validation report; 12 for the first evaluation; null for the final evaluation. */
  month: number | null;
  /** The day the count runs from: the reporting date, or the last day of the period the evaluation covers. */
  from: string;
  dueBy: string;
}

export interface StemOptReportsResult {
  /** Every report, the earliest due first. */
  reports: StemOptReport[];
  /** The last day is more than 24 months after the first: not a 24-month extension's dates. */
  longerThan24Months: boolean;
}

export function stemOptReports(input: { start: string; end: string }): StemOptReportsResult {
  const start = day("start", input.start);
  const end = day("end", input.end);
  if (end < start) throw new Error("end: the extension's last day comes before its first");
  const reports: StemOptReport[] = [];
  // A full extension's 24-month mark is the day after its last day, so a reporting date up to that day is inside it.
  const lastReportingDay = addDays(end, 1);
  for (const month of STEM_VALIDATION_MONTHS) {
    const at = addMonths(start, month);
    if (at > lastReportingDay) break;
    reports.push({ kind: "validation", month, from: iso(at), dueBy: addBusinessDays(iso(at), STEM_VALIDATION_BUSINESS_DAYS) });
  }
  const firstYearEnds = addDays(addMonths(start, 12), -1);
  // With the training over by then, the final evaluation is the only one.
  if (firstYearEnds < end) {
    reports.push({ kind: "evaluation", month: 12, from: iso(firstYearEnds), dueBy: iso(addDays(firstYearEnds, STEM_EVALUATION_DAYS)) });
  }
  reports.push({ kind: "evaluation", month: null, from: iso(end), dueBy: iso(addDays(end, STEM_EVALUATION_DAYS)) });
  const rank = (r: StemOptReport) => (r.kind === "validation" ? 0 : 1);
  reports.sort((a, b) => (a.dueBy === b.dueBy ? rank(a) - rank(b) : a.dueBy < b.dueBy ? -1 : 1));
  return { reports, longerThan24Months: end > addMonths(start, 24) };
}

/**
 * Full-time CPT toward the year that ends post-completion OPT. 8 CFR 214.2(f)(10)(i), read on the eCFR Monday,
 * December 14 2026 (title 8 up to date as of December 10 2026): "Students who have received one year or more of full
 * time curricular practical training are ineligible for post-completion academic training", and the DSO "will indicate
 * whether the training is full-time or part-time". Part-time CPT isn't counted. ICE's SEVIS Help Hub, "F-1 Curricular
 * Practical Training (CPT)" (last updated August 24 2026): "One year of full-time CPT eliminates a student's eligibility
 * for OPT", full time being "More than 20 hours per week".
 *
 * The regulation says "one year" without counting it in days: a year is taken as 365 days here, each calendar day of
 * an authorization counted once however many overlap. 214.2(f)(10) gives a student another 12 months of practical
 * training at a higher educational level, so the count is one level's CPT.
 */
export const CPT_ONE_YEAR_DAYS = 365;

export interface CptPeriod {
  start: string;
  end: string;
  fullTime: boolean;
}

export interface CptResult {
  /** Calendar days inside at least one full-time authorization. */
  fullTimeDays: number;
  /** Calendar days inside part-time authorizations only: not counted. */
  partTimeDays: number;
  /** Full-time days still short of the year; 0 once it's reached. */
  daysLeft: number;
  reachesOneYear: boolean;
  /** The full-time day that makes the year, once reached. */
  yearReachedOn: string | null;
}

export function fullTimeCptDays(periods: readonly CptPeriod[]): CptResult {
  const full = new Set<string>();
  const part = new Set<string>();
  periods.forEach((p, i) => {
    const s = day(`CPT ${i + 1} start`, p.start);
    const e = day(`CPT ${i + 1} end`, p.end);
    if (e < s) throw new Error(`CPT ${i + 1}: its last day comes before its first`);
    for (let d = s; d <= e; d = addDays(d, 1)) (p.fullTime ? full : part).add(iso(d));
  });
  const fullDays = [...full].sort();
  const reaches = fullDays.length >= CPT_ONE_YEAR_DAYS;
  return {
    fullTimeDays: fullDays.length,
    partTimeDays: [...part].filter((d) => !full.has(d)).length,
    daysLeft: Math.max(0, CPT_ONE_YEAR_DAYS - fullDays.length),
    reachesOneYear: reaches,
    yearReachedOn: reaches ? (fullDays[CPT_ONE_YEAR_DAYS - 1] ?? null) : null,
  };
}
