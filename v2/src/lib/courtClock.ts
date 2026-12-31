/**
 * The court clock: how long an immigration court case has been open, beside its court's median.
 *
 * THE MEDIAN is the court's `median_days` in perm_docs['eoir_courts'] (scripts/ingest_eoir_courts.py, "Median days"):
 * the middle wait of the removal, deportation, exclusion, asylum-only and withholding-only cases the court decided in
 * the newest full fiscal year, from the day the court received the case's first proceeding to the decision. So the
 * clock counts from the same start: the day the court received the case, or the date on the Notice to Appear (EOIR's
 * own fallback when the received day is blank).
 *
 * A SAVED CASE counts from the date on its Notice to Appear when it keeps one (convex/lib/caseOutcomes.ts), until a judge
 * decides it. Without one its clock counts from its earliest hearing on or before today, which comes after the court
 * received the case, so the count is a floor ("at least"), and a floor under the median says nothing about which side of
 * it the case is on. It's shown only while a hearing is still ahead,
 * the record's own sign that the case is open.
 *
 * Days are counted by `daysBetween` (convex/lib/time.ts), the one day difference for the site and Convex.
 */
import { daysBetween } from "@/lib/time";
import { formatDays } from "@/lib/format";

export interface CourtClock {
  /** Days from the start to today. */
  days: number;
  /** The court's median days from a case's start to its decision. */
  median: number;
  /** `days` is a floor: counted from a day after the case began (a saved case's first hearing). */
  atLeast: boolean;
  /** Counted from the date on the Notice to Appear, which can come before the court received the case. */
  fromNotice?: boolean;
}

/**
 * The clock for a case that began on `start`, or null when either side isn't known: a start that isn't a real day or
 * is after today, or a court with no median (under the loader's smallest count).
 */
export function courtClock(
  start: string | null | undefined,
  today: string,
  medianDays: number | null | undefined,
  atLeast = false,
): CourtClock | null {
  if (!start || typeof medianDays !== "number" || !Number.isFinite(medianDays) || medianDays <= 0) return null;
  const days = daysBetween(start, today);
  if (!Number.isFinite(days) || days < 0) return null;
  return { days, median: Math.round(medianDays), atLeast };
}

/**
 * A saved case's clock: from its Notice to Appear, else its first hearing (hearingClockStart), and none once a judge has
 * decided it, until a higher court sends it back.
 */
export function savedCaseCourtClock(
  c: { noticeToAppearDate?: string | null; asylumJudgeDecisionDate?: string | null; asylumRemandDate?: string | null; courtHearings?: readonly HearingDay[] | null },
  today: string,
  medianDays: number | null | undefined,
): CourtClock | null {
  const decided = c.asylumJudgeDecisionDate;
  if (decided && !(c.asylumRemandDate && c.asylumRemandDate >= decided)) return null;
  if (c.noticeToAppearDate) {
    const clock = courtClock(c.noticeToAppearDate, today, medianDays);
    return clock && { ...clock, fromNotice: true };
  }
  return courtClock(hearingClockStart(c.courtHearings, today), today, medianDays, true);
}

interface HearingDay {
  date: string;
}

/**
 * A saved case's clock start: its earliest hearing on or before today, only while a hearing is still ahead (on today
 * or later). Null otherwise: no hearing has happened yet, or none is ahead to say the case is still open.
 */
export function hearingClockStart(hearings: readonly HearingDay[] | null | undefined, today: string): string | null {
  const list = hearings ?? [];
  if (!list.some((h) => h.date >= today)) return null;
  const past = list.map((h) => h.date).filter((d) => d <= today).sort();
  return past[0] ?? null;
}

/**
 * The clock in words: `headline` is "Open N days. The court's median is M days."; `detail` says what the median is
 * and how the case stands against it. A floor under the median isn't compared: the case may already be past it.
 */
export function courtClockWords(clock: CourtClock, fy: number | null): { headline: string; detail: string } {
  const { days, median, atLeast } = clock;
  const headline = `Open ${atLeast ? "at least " : ""}${formatDays(days)}. Half of this court's cases took ${formatDays(median)} or less.`;
  const year = fy ? `in FY${fy}` : "in its newest full year";
  const what = `Half the cases this court decided ${year} took ${formatDays(median)} or less, from the day it received the case to the decision.`;
  const floor = atLeast ? "at least " : "";
  const parts = [what];
  if (days > median) parts.push(`This case has been open ${floor}${formatDays(days - median)} longer than that.`);
  else if (days === median) parts.push(`This case has been open ${atLeast ? "at least" : "exactly"} that long.`);
  else if (!atLeast) parts.push(`This case is ${formatDays(median - days)} short of it.`);
  if (atLeast) parts.push("Counted from the first hearing listed, so the case may have been open longer.");
  if (clock.fromNotice) parts.push("Counted from the date on the Notice to Appear. The court counts from the day it received the case, which can be later.");
  return { headline, detail: parts.join(" ") };
}
