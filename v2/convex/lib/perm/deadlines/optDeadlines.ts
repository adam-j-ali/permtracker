/**
 * An OPT case's days ahead: the last day on the card, the last day inside the unemployment limit, and on a STEM
 * extension the next validation report and the next self-evaluation.
 *
 * Every day comes from the public calculators' one rule (../calculators/f1Dates.ts optUnemploymentFromJobs and
 * stemOptReports, where the sources are quoted), never a copy. The rules, read on the eCFR (title 8 current to
 * December 18 2026):
 *  - 8 CFR 214.2(f)(10)(ii)(E): 90 days without a job on post-completion OPT, 150 in all with a STEM extension. On a
 *    STEM case the limit's day waits until the first OPT's days are typed: without them any day named would be late.
 *  - 8 CFR 214.2(f)(12)(ii)(B): "The validation report is due to the student's DSO within 10 business days of each
 *    reporting date."
 *  - 8 CFR 214.2(f)(10)(ii)(C)(9)(i): the 12-month and final evaluations reach the DSO "no later than 10 days following
 *    the conclusion of the reporting period or conclusion of his or her practical training opportunity, respectively".
 *    A job that ends before the extension owes its final evaluation 10 days after its own last day.
 *
 * Each holds on an open OPT case that wasn't denied, through its own day: once passed it leaves every list, and the case
 * page says what to do about it (the clock's own lines, the list of reports). The reminders and any calendar outside the
 * app wait for their switch (../../optRoad.ts optRemindersOpen). Personal-only (../greenCard.ts PERSONAL_ONLY_FIELDS):
 * never a second reminder recipient, a firm's client view, the assistant or a public figure.
 *
 * @module
 */
import { optUnemploymentFromJobs, stemOptReports, type StemOptReport } from "../calculators/f1Dates";
import { dayFromNumber, dayNumber } from "../../time";
import { STEM_REPORT_FIELDS, type StemReportField } from "../../stemReports";

export const OPT_DEADLINE_TYPES = ["opt_ends", "opt_unemployment_limit", "stem_validation_due", "stem_evaluation_due"] as const;
export type OptDeadlineType = (typeof OPT_DEADLINE_TYPES)[number];

/** What each date is called wherever it's listed: the dashboard, the calendars and the reminders. */
export const OPT_DEADLINE_LABELS: Record<OptDeadlineType, string> = {
  opt_ends: "OPT ends",
  opt_unemployment_limit: "Unemployment limit reached",
  stem_validation_due: "STEM OPT validation report due",
  stem_evaluation_due: "STEM OPT self-evaluation due",
};

/** What each date means, in one plain line: shown in the reminder and beside the date in the calendars. */
export const OPT_DEADLINE_NOTES: Record<OptDeadlineType, string> = {
  opt_ends: "This is the last day on your card. A STEM extension has to be filed before your first OPT ends, and an H-1B cap petition filed on time can carry your OPT past its end.",
  opt_unemployment_limit: "Without a job, this is the last day inside the limit your OPT allows. Report a new job to your school as soon as you have one.",
  stem_validation_due: "Confirm your address, your employer and your job with your designated school official (DSO) by this day.",
  stem_evaluation_due: "You and your employer both sign it, and your designated school official (DSO) needs it by this day.",
};

/** Whether a deadline type is an OPT case's. */
export function isOptDeadlineType(type: string): type is OptDeadlineType {
  return (OPT_DEADLINE_TYPES as readonly string[]).includes(type);
}

/** The case's fields the days are drawn from: the card's, the job's, the days counted earlier, and the reports done. */
export const OPT_INPUT_FIELDS = [
  "optCategory",
  "optDenialDate",
  "optStartDate",
  "optEndDate",
  "optEmploymentStartDate",
  "optEmploymentEndDate",
  "optUnemploymentDaysBefore",
  ...STEM_REPORT_FIELDS,
] as const;
export type OptInputField = (typeof OPT_INPUT_FIELDS)[number];

/** A case, read for its OPT facts: any object, its other fields ignored. */
export type OptFacts = object;
const addDaysISO = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const get = (c: OptFacts, field: string): unknown => (c as Record<string, unknown>)[field];
const dayOf = (v: unknown): string | null => (typeof v === "string" && DAY.test(v) ? v : null);

/** Each of those fields an OPT case holds a value in; nothing for any other case, which reads as it did. */
export function optFieldsOf(c: OptFacts): Partial<Record<OptInputField, string>> {
  if (get(c, "caseBasis") !== "opt") return {};
  const out: Partial<Record<OptInputField, string>> = {};
  for (const field of OPT_INPUT_FIELDS) {
    const value = get(c, field);
    if (typeof value === "string" && value !== "") out[field] = value;
  }
  return out;
}

/** The STEM extension, (c)(3)(C): 150 days in all. Anything else counts as post-completion OPT's 90. */
export function isStemOpt(c: OptFacts): boolean {
  return get(c, "optCategory") === "c3c";
}

/** The days counted earlier, as typed: a whole number, or null when none is typed. */
export function optDaysBefore(c: OptFacts): number | null {
  const v = get(c, "optUnemploymentDaysBefore");
  return typeof v === "string" && /^\d{1,3}$/.test(v.trim()) ? Number(v.trim()) : null;
}

/** The newest job as the case keeps it: its first day, and its last when it has ended. */
export function optJobsOf(c: OptFacts): { start: string; end?: string }[] {
  const start = dayOf(get(c, "optEmploymentStartDate"));
  const end = dayOf(get(c, "optEmploymentEndDate"));
  return start ? [{ start, ...(end && end >= start ? { end } : {}) }] : [];
}

/** Longer than any OPT and its extension: where the count stops when the case has no last day. */
const HORIZON_DAYS = 1200;

/**
 * The last day inside the unemployment limit if nothing changes, whatever today is: the day before the first day past
 * it. Null while a job goes on, when the OPT ends first, and on a STEM extension until the first OPT's days are typed.
 */
export function optLimitDay(c: OptFacts): string | null {
  const start = dayOf(get(c, "optStartDate"));
  const before = optDaysBefore(c);
  const stem = isStemOpt(c);
  if (!start || (stem && before === null)) return null;
  try {
    const end = dayOf(get(c, "optEndDate"));
    const { firstDayOver } = optUnemploymentFromJobs({
      optStart: start,
      ...(end ? { optEnd: end } : {}),
      stem,
      jobs: optJobsOf(c),
      today: addDaysISO(start, HORIZON_DAYS),
      usedBefore: before ?? 0,
    });
    return firstDayOver ? addDaysISO(firstDayOver, -1) : null;
  } catch {
    // A saved day that isn't a real calendar day dates nothing.
    return null;
  }
}

export interface CaseStemReport extends StemOptReport {
  /** The case's field that says it's in. */
  field: Exclude<StemReportField, "optTrainingPlanDate">;
  /** The day it was given to the school, when the case says so. */
  doneOn: string | null;
}

/** How long before a job's last day its final evaluation can be written: an earlier one is an earlier job's. */
const FINAL_EVALUATION_LEAD_DAYS = 90;

/**
 * A STEM extension's reports and self-evaluations with their due days, the earliest first, each with the day it was
 * done. Empty without the extension's first and last day. The validation reports follow the extension; the
 * self-evaluations follow the job, whose own last day comes first when it ends early.
 */
export function stemReportsOf(c: OptFacts): CaseStemReport[] {
  const start = dayOf(get(c, "optStartDate"));
  const end = dayOf(get(c, "optEndDate"));
  if (!isStemOpt(c) || !start || !end) return [];
  const jobEnd = optJobsOf(c)[0]?.end;
  const trainingEnds = jobEnd && jobEnd >= start && jobEnd < end ? jobEnd : end;
  try {
    const validations = stemOptReports({ start, end }).reports.filter((r) => r.kind === "validation");
    const evaluations = stemOptReports({ start, end: trainingEnds }).reports.filter((r) => r.kind === "evaluation");
    return [...validations, ...evaluations]
      .map((r): CaseStemReport => {
        const field = (r.kind === "validation" ? `optValidation${r.month}Date` : r.month === 12 ? "optEvaluation12Date" : "optEvaluationFinalDate") as CaseStemReport["field"];
        const kept = dayOf(get(c, field));
        const earlierJobs = field === "optEvaluationFinalDate" && kept !== null && kept < addDaysISO(r.from, -FINAL_EVALUATION_LEAD_DAYS);
        return { ...r, field, doneOn: earlierJobs ? null : kept };
      })
      .sort((a, b) => a.dueBy.localeCompare(b.dueBy));
  } catch {
    return [];
  }
}

/** How long after a new job starts on a STEM extension its own I-983 is due. */
const NEW_JOB_PLAN_DAYS = 10;

/**
 * A new employer's training plan on a STEM extension: "the student must submit, within 10 days of beginning the new
 * practical training opportunity, a new Form I-983" (8 CFR 214.2(f)(10)(ii)(C)(7)(iv)). The day it's due, for a job that
 * started after the extension did; null otherwise, and once an I-983 from after the extension's first day is in (the
 * first one goes to the school before it).
 */
export function newJobPlanDue(c: OptFacts): string | null {
  const start = dayOf(get(c, "optStartDate"));
  const job = optJobsOf(c)[0]?.start;
  if (!isStemOpt(c) || !start || !job || job <= start) return null;
  const given = dayOf(get(c, "optTrainingPlanDate"));
  return given && given > start ? null : addDaysISO(job, NEW_JOB_PLAN_DAYS);
}

/** The day a kind falls on for the case, or undefined when there's none. `today` skips the reports already past. */
export function optDeadlineDate(type: OptDeadlineType, c: OptFacts, today?: string): string | undefined {
  if (get(c, "caseBasis") !== "opt" || dayOf(get(c, "optDenialDate"))) return undefined;
  switch (type) {
    case "opt_ends":
      return dayOf(get(c, "optEndDate")) ?? undefined;
    case "opt_unemployment_limit":
      return optLimitDay(c) ?? undefined;
    case "stem_validation_due":
    case "stem_evaluation_due": {
      const kind = type === "stem_validation_due" ? "validation" : "evaluation";
      return stemReportsOf(c).find((r) => r.kind === kind && !r.doneOn && (!today || r.dueBy >= today))?.dueBy;
    }
  }
}
