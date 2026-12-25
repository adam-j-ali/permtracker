/**
 * The rules of the uptime history (convex/uptime.ts), pure.
 *
 * WHAT A DAY HOLDS. One row per Eastern day: the checks made, the checks answered, the longest run of failed checks
 * and when the first and last were made. A check that didn't run, or that met a challenge meant for robots, is
 * NOT CHECKED: it's never counted as answered, and never as failed, because we don't know.
 */
import { dayFromNumber, dayNumber, easternDay } from "./time";

export const CHECK_MINUTES = 5;
export const CHECKS_A_DAY = (24 * 60) / CHECK_MINUTES;
/** Under this share of a day's checks made, a day with none missed is "not checked" rather than "all answered". */
export const CHECKED_SHARE = 0.9;
export const KEEP_DAYS = 400;
/** A percentage is shown only from this many days. */
export const PERCENT_FROM_DAYS = 30;

export type Reply = "answered" | "failed" | "challenged";

/** One check asks two addresses. A failure of either is a failed check; a challenge leaves it not checked. */
export function outcomeOf(replies: readonly Reply[]): "answered" | "failed" | "unchecked" {
  if (replies.includes("failed")) return "failed";
  return replies.includes("challenged") ? "unchecked" : "answered";
}

export interface DayRow {
  day: string;
  checks: number;
  answered: number;
  /** Failed checks in a row, ending at `lastAt`. */
  failRun: number;
  longestFailMinutes: number;
  firstAt: number;
  lastAt: number;
}

/** The day's row after one check made at `at`. A new day starts its own row. */
export function addCheck(row: DayRow | null, at: number, answered: boolean): DayRow {
  const day = easternDay(at);
  const was = row?.day === day ? row : null;
  // A run of failures is broken by an answer, and by a check that was missed: unchecked time isn't known to be down.
  const follows = was !== null && at - was.lastAt <= CHECK_MINUTES * 1.5 * 60_000;
  const failRun = answered ? 0 : (follows ? was.failRun : 0) + 1;
  return {
    day,
    checks: (was?.checks ?? 0) + 1,
    answered: (was?.answered ?? 0) + (answered ? 1 : 0),
    failRun,
    longestFailMinutes: Math.max(was?.longestFailMinutes ?? 0, failRun * CHECK_MINUTES),
    firstAt: was?.firstAt ?? at,
    lastAt: at,
  };
}

/** The oldest day still kept on the day `today`. */
export const oldestKept = (today: string): string => dayFromNumber(dayNumber(today) - KEEP_DAYS + 1);

export type DayState = "answered" | "missed" | "unchecked";

export interface DayView {
  day: string;
  state: DayState;
  checks: number;
  answered: number;
  longestFailMinutes: number;
}

export interface History {
  /** The first full day of checks. */
  since: string;
  days: DayView[];
  checks: number;
  answered: number;
  /** The share of checks made that were answered, rounded down; null under 30 days. */
  percent: number | null;
}

/**
 * What the status page shows: every full day from the one after recording began (that first day is a part of a day)
 * to yesterday, a day with no row as not checked. Null until one full day exists. At most `limit` days, the newest.
 */
export function historyOf(rows: readonly Omit<DayRow, "failRun" | "firstAt" | "lastAt">[], today: string, limit = 90): History | null {
  if (rows.length === 0) return null;
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const began = rows.reduce((a, r) => (r.day < a ? r.day : a), rows[0]!.day);
  const last = dayNumber(today) - 1;
  const start = Math.max(dayNumber(began) + 1, last - limit + 1);
  if (start > last) return null;
  const days: DayView[] = [];
  for (let n = start; n <= last; n += 1) {
    const day = dayFromNumber(n);
    const r = byDay.get(day);
    const checks = r?.checks ?? 0;
    const answered = r?.answered ?? 0;
    const state: DayState = answered < checks ? "missed" : checks < CHECKS_A_DAY * CHECKED_SHARE ? "unchecked" : "answered";
    days.push({ day, state, checks, answered, longestFailMinutes: r?.longestFailMinutes ?? 0 });
  }
  const checks = days.reduce((a, d) => a + d.checks, 0);
  const answered = days.reduce((a, d) => a + d.answered, 0);
  return {
    since: days[0]!.day,
    days,
    checks,
    answered,
    percent: days.length >= PERCENT_FROM_DAYS && checks > 0 ? Math.floor((answered / checks) * 10_000) / 100 : null,
  };
}
