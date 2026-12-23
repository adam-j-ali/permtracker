/**
 * The days a PERM case's wage review and supervised recruitment (../../dolReviewSteps.ts) put on the central deadline list.
 *
 * THE NEXT WAGE REVIEW. DOL's announcement of November 1 2019 (flag.dol.gov/announcements/11-01-2019, read December 23
 * 2026) has a PERM's Center Director review asked for "within 30 calendar days of the redetermination date", whether the
 * redetermination affirmed the wage or modified it. 20 CFR 656.41(d) (read the same day): "Any employer desiring review of
 * the director's determination must make a request for review by the BALCA within 30 days of the date of the Director's
 * decision." The first request, 30 days from the determination, stays a line on the case (calculators/pwdReview.ts): most
 * employers never ask, so it's no deadline until a review has begun.
 *
 * SUPERVISED RECRUITMENT, 20 CFR 656.21 (read December 23 2026): (b)(1) the draft advertisement goes to the Certifying
 * Officer "within 30 days of being notified that supervised recruitment is required"; (e) the signed report "within 30 days
 * of the Certifying Officer's request for such a report"; (f) with no answer in time "the CO shall deny the application";
 * (g) the officer "may provide one extension". So the day typed from the letter or an extension is the one that counts, and
 * without one it's DOL's day + 30.
 *
 * All calendar days. Neither rule moves a day that falls on a weekend or a holiday.
 *
 * @module
 */
import { addDays, format, parseISO } from "date-fns";

import { isValidISODate } from "../../dateValidation";
import { PWD_REVIEW_STEPS, type DolReviewFacts, type PwdReviewStep } from "../../dolReviewSteps";

/** 20 CFR 656.41(a) and (d), and DOL's announcement of November 1 2019 for the step between them. */
export const PWD_REVIEW_DAYS = 30;
/** 20 CFR 656.21(b)(1) and (e). */
export const SUPERVISED_ANSWER_DAYS = 30;

export const DOL_REVIEW_DEADLINE_TYPES = ["pwd_review_due", "supervised_ad_due", "supervised_report_due"] as const;
export type DolReviewDeadlineType = (typeof DOL_REVIEW_DEADLINE_TYPES)[number];

export const DOL_REVIEW_DEADLINE_LABELS: Record<DolReviewDeadlineType, string> = {
  pwd_review_due: "Last day to ask for the next wage review",
  supervised_ad_due: "Supervised recruitment draft ad due",
  supervised_report_due: "Supervised recruitment report due",
};

export function isDolReviewDeadlineType(type: string): type is DolReviewDeadlineType {
  return (DOL_REVIEW_DEADLINE_TYPES as readonly string[]).includes(type);
}

const plus = (day: string, days: number) => format(addDays(parseISO(day), days), "yyyy-MM-dd");
const held = (day: string | null | undefined): string | null => (day && isValidISODate(day) ? day : null);

/**
 * Where a wage review stands, from the furthest step that holds a day: waiting for DOL's answer since the day it was
 * asked, or answered, with the next step and the last day to ask for it (none after BALCA). Null with no review begun.
 */
export type PwdReviewStanding =
  | { state: "waiting"; step: PwdReviewStep; since: string }
  | { state: "answered"; step: PwdReviewStep; on: string; outcome: string | null; next: PwdReviewStep | null; due: string | null };

export function pwdReviewStanding(c: DolReviewFacts): PwdReviewStanding | null {
  for (let i = PWD_REVIEW_STEPS.length - 1; i >= 0; i--) {
    const step = PWD_REVIEW_STEPS[i]!;
    const on = held(c[step.answered]);
    if (on) {
      const next = PWD_REVIEW_STEPS[i + 1] ?? null;
      return { state: "answered", step, on, outcome: c[step.outcome] || null, next, due: next ? plus(on, PWD_REVIEW_DAYS) : null };
    }
    const since = held(c[step.asked]);
    if (since) return { state: "waiting", step, since };
  }
  return null;
}

/** The day a kind falls on for the case, or undefined while it has none or has been met. */
export function dolReviewDeadlineDate(type: DolReviewDeadlineType, c: DolReviewFacts): string | undefined {
  if (type === "pwd_review_due") {
    const at = pwdReviewStanding(c);
    return (at?.state === "answered" && at.due) || undefined;
  }
  const [from, due, sent] =
    type === "supervised_ad_due"
      ? [c.supervisedNoticeDate, c.supervisedAdDueDate, c.supervisedAdSentDate]
      : [c.supervisedReportAskedDate, c.supervisedReportDueDate, c.supervisedReportSentDate];
  if (sent) return undefined;
  const start = held(from);
  return held(due) ?? (start ? plus(start, SUPERVISED_ANSWER_DAYS) : undefined);
}

/**
 * Whether a passed day is no longer worth listing. An unasked wage review is a choice, so it goes the day after. A draft
 * or a report counted here, with no day typed, goes after another 30 days: it was most likely sent and never recorded. A
 * day someone typed stays.
 */
export function dolReviewLapsed(type: DolReviewDeadlineType, c: DolReviewFacts, daysUntil: number): boolean {
  if (type === "pwd_review_due") return daysUntil < 0;
  const typed = type === "supervised_ad_due" ? c.supervisedAdDueDate : c.supervisedReportDueDate;
  return !typed && daysUntil < -SUPERVISED_ANSWER_DAYS;
}
