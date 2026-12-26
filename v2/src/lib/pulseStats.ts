/**
 * The daily pulse: DOL's last working day of PERM decisions our sweep
 * observed, how it compares with the same weekday before it, the week's and
 * the month's figures, and the average by day of the week (the decisions
 * chart's own numbers are src/lib/decisionPeriods.ts). Pure, so the `unit` project can
 * test it; the read is src/lib/db/pulse.ts.
 *
 * WHY THE LAST WORKING DAY AND NOT THE NEWEST DAY. On Tuesday Oct 13 2026 the
 * homepage board read "Decided Oct 12: 11": Columbus Day, DOL closed, and a
 * reader saw DOL all but stop. A weekend does the same every Monday morning
 * (Sunday's 6). So the headline is the newest Monday-to-Friday day that isn't
 * a federal holiday, the holidays after it are named (`closedAfter`), and no
 * holiday counts toward a typical day.
 *
 * WHY "A TYPICAL TUESDAY" AND NOT "THE DAY BEFORE". DOL decides a fraction as
 * much at weekends, so a Monday against the Sunday before it reads as a jump
 * of thousands of percent, and a Saturday against a Friday as a collapse. The
 * comparison that means something is the same weekday over the weeks before.
 *
 * Nothing here is projected. Every figure is a count of decisions DOL made,
 * dated by the day DOL worked (the day our sweep saw them change, or the day
 * before when it saw them before 7 AM Eastern).
 */
import { certifiedShareOfOutcomes } from "@convex/lib/approval";
import { dolClosedName, dolClosedWords, federalOfficesOpen } from "@/lib/perm";
import { formatInt } from "@/lib/format";
import { dayFromNumber, dayNumber, daysBetween } from "@/lib/time";
import { monthDay, weekdayName } from "@convex/lib/months";

import {
  type ActivityDay,
  type WeekdayProfile,
  weekdayIndex,
  weekdayProfile,
} from "./activityStats";

export interface ClosedDay {
  date: string;
  /** What it was, as a person reads it: "Columbus Day, a federal holiday", "a day off by executive order". */
  name: string;
  /** What our sweep still saw decided that day (employers withdraw on holidays too). */
  total: number;
}

export interface PulseHeadline {
  /** DOL's last working day on record (the newest day when none is a working day). */
  day: ActivityDay;
  /** Mean total of the same weekday over the earlier weeks, holidays left out, or null with none on record. */
  typical: number | null;
  /** Whole-percent change against `typical`, or null. */
  changePct: number | null;
  /** How many earlier same weekdays `typical` is the mean of. */
  compared: number;
  /** The days on record after `day` that DOL was closed, oldest first. */
  closedAfter: ClosedDay[];
}

function byDate(days: readonly ActivityDay[]): ActivityDay[] {
  return [...days].sort((a, b) => a.date.localeCompare(b.date));
}

/** A day DOL decides cases: Monday to Friday, not a federal holiday nor a day closed by executive order. */
export function isDolWorkday(iso: string): boolean {
  return federalOfficesOpen(iso);
}

/**
 * DOL's newest whole working day before `today` and the same weekday before it, in one sentence, or null with no such
 * day. Both are days the check holds and DOL worked: a day it doesn't hold is never read as zero, and Christmas Day is
 * never set against an ordinary Friday.
 */
export function newestDaySaid(days: readonly ActivityDay[], today: string): string | null {
  const whole = days.filter((d) => d.date < today && isDolWorkday(d.date));
  const newest = whole.at(-1);
  if (!newest) return null;
  const weekday = weekdayName(newest.date) ?? "";
  const said = `By our check, DOL decided ${formatInt(newest.total)} PERM ${newest.total === 1 ? "case" : "cases"} on ${weekday}, ${monthDay(newest.date) ?? newest.date}`;
  const before = whole.find((d) => d.date === dayFromNumber(dayNumber(newest.date) - 7));
  if (!before) return `${said}.`;
  const change = newest.total - before.total;
  // A second sentence: the date and the difference side by side read as one number.
  if (change === 0) return `${said}. That's the same as the ${weekday} before.`;
  return `${said}. That's ${formatInt(Math.abs(change))} ${change > 0 ? "more" : "fewer"} than the ${weekday} before.`;
}

/** The same weekday in the `weeks` before `date`, oldest first, the days DOL was closed left out. */
export function sameWeekdaysBefore(days: readonly string[], date: string, weeks = 4): string[] {
  const wd = weekdayIndex(date);
  return days
    .filter((d) => d < date && weekdayIndex(d) === wd && dolClosedName(d) === null)
    .sort((a, b) => a.localeCompare(b))
    .slice(-weeks);
}

/**
 * What this weekday usually brings: the mean of `key` over the same weekday in the `weeks` before `date`, the days DOL
 * was closed left out (a zero would drag the mean). Null with no earlier day to compare with.
 * One rule for the homepage's board and the daily page's chips.
 */
export function usualFor(
  days: readonly ActivityDay[],
  date: string,
  key: "total" | "certified" | "denied" | "withdrawn",
  weeks = 4,
): { usual: number; compared: number } | null {
  const like = new Set(sameWeekdaysBefore(days.map((d) => d.date), date, weeks));
  const earlier = byDate(days).filter((d) => like.has(d.date));
  if (earlier.length === 0) return null;
  return { usual: Math.round(earlier.reduce((a, d) => a + d[key], 0) / earlier.length), compared: earlier.length };
}

/** DOL's last working day and how it stands against the same weekday in the `weeks` before it. */
export function pulseHeadline(days: readonly ActivityDay[], weeks = 4): PulseHeadline | null {
  if (days.length === 0) return null;
  const sorted = byDate(days);
  const workdays = sorted.filter((d) => isDolWorkday(d.date));
  const day = workdays[workdays.length - 1] ?? sorted[sorted.length - 1]!;
  const closedAfter: ClosedDay[] = [];
  for (const d of sorted) {
    if (d.date <= day.date) continue;
    const name = dolClosedWords(d.date);
    if (name) closedAfter.push({ date: d.date, name, total: d.total });
  }
  const against = usualFor(sorted, day.date, "total", weeks);
  if (!against) return { day, typical: null, changePct: null, compared: 0, closedAfter };
  const typical = against.usual;
  const changePct = typical > 0 ? Math.round(((day.total - typical) / typical) * 100) : null;
  return { day, typical, changePct, compared: against.compared, closedAfter };
}

/**
 * Mean decisions by weekday over the last `weeks` weeks, Monday first.
 * The days DOL was closed are left out: Columbus Day's 11 isn't a typical Monday.
 *
 * A weekday with no day in the window has `days: 0` and is drawn as absent,
 * never as a zero: no Saturday on record is not "DOL decided nothing on
 * Saturdays".
 */
export function recentWeekdays(days: readonly ActivityDay[], weeks = 4): WeekdayProfile[] {
  return weekdayProfile(byDate(days).slice(-weeks * 7).filter((d) => dolClosedName(d.date) === null));
}

/** Share of a day's decisions that were certifications, whole percent, or null on an empty day. */
export function certifiedShare(day: ActivityDay): number | null {
  const share = certifiedShareOfOutcomes(day.certified, day.total);
  return share === null ? null : Math.round(share * 100);
}

export interface PulseSummary {
  /** Decisions in the 7 calendar days ending on the newest day. */
  last7: number;
  /** Decisions in the 7 calendar days before those, or null when the record doesn't reach back that far. */
  prior7: number | null;
  /** Decisions in the 30 calendar days ending on the newest day. */
  last30: number;
  /** Mean decisions on a DOL working day (Monday to Friday, not a federal holiday) in those 30 days, or null with none. */
  weekdayAvg: number | null;
  /** Share of the 30 days' decisions that were certifications, whole percent, or null. */
  certifiedPct: number | null;
}

/**
 * The few numbers a reader wants before any chart: how many in the last week,
 * the last month, on a typical working day, and how many were approvals.
 * Windows are CALENDAR days back from the newest day, so a missing day counts
 * as nothing rather than pulling an older day into the window.
 */
export function pulseSummary(days: readonly ActivityDay[]): PulseSummary | null {
  if (days.length === 0) return null;
  const sorted = byDate(days);
  const newest = sorted[sorted.length - 1]!.date;
  const within = (n: number) => sorted.filter((d) => daysBetween(d.date, newest) < n);
  const sum = (rows: readonly ActivityDay[], key: "total" | "certified") => rows.reduce((a, r) => a + r[key], 0);
  const month = within(30);
  const weekdays = month.filter((d) => isDolWorkday(d.date));
  const last30 = sum(month, "total");
  const last7 = sum(within(7), "total");
  // The week before, only when the record covers its first day: a part week would read as a drop.
  const prior7 = daysBetween(sorted[0]!.date, newest) >= 13 ? sum(within(14), "total") - last7 : null;
  return {
    last7,
    prior7,
    last30,
    weekdayAvg: weekdays.length ? Math.round(sum(weekdays, "total") / weekdays.length) : null,
    certifiedPct: last30 > 0 ? Math.round((sum(month, "certified") / last30) * 100) : null,
  };
}
