/**
 * When the server asks DOL about every pending PERM case, on an Eastern clock.
 *
 * The daily page says when its list was last read and when the next read starts. Those times are the server's
 * timers (scripts/oracle/systemd/permtracker-sweep@case-status-*.timer), and sweepSchedule.test.ts reads the timer
 * files, so a timer that moves fails the build until this list moves with it.
 *
 * A pass takes about half an hour before the pages show it, so a page says "starts at", never "updates at".
 */

import { easternDay } from "@/lib/time";

export interface CaseCheck {
  /** "HH:MM", 24-hour, Eastern. */
  at: string;
  /** Monday to Friday only. */
  weekdays: boolean;
}

export const CASE_CHECKS: readonly CaseCheck[] = [
  { at: "04:10", weekdays: false },
  { at: "10:40", weekdays: true },
  { at: "15:40", weekdays: false },
  { at: "20:10", weekdays: false },
];

const EASTERN_PARTS = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "numeric", hourCycle: "h23" });

function easternClock(ms: number): string {
  const parts = EASTERN_PARTS.formatToParts(ms);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "0";
  return `${get("hour").padStart(2, "0")}:${get("minute").padStart(2, "0")}`;
}

/** The instant an Eastern wall-clock time falls on, or null for a time a clock change skips. */
function easternInstant(day: string, at: string): number | null {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = at.split(":").map(Number);
  if (!y || !m || !d || hh === undefined || mm === undefined) return null;
  // Eastern is UTC-4 or UTC-5: one of the two lands on the asked-for wall clock.
  for (const offset of [4, 5]) {
    const ms = Date.UTC(y, m - 1, d, hh + offset, mm);
    if (easternDay(ms) === day && easternClock(ms) === at) return ms;
  }
  return null;
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const isWeekday = (day: string) => {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay();
  return dow >= 1 && dow <= 5;
};

/** When the next check starts after `ms`, epoch ms. Looks a week ahead, which always holds one. */
export function nextCheckAfter(ms: number): number | null {
  let day = easternDay(ms);
  for (let i = 0; i < 8; i++, day = nextDay(day)) {
    for (const c of CASE_CHECKS) {
      if (c.weekdays && !isWeekday(day)) continue;
      const at = easternInstant(day, c.at);
      if (at !== null && at > ms) return at;
    }
  }
  return null;
}

/** "3:40 PM" for "15:40". */
export function clockLabel(at: string): string {
  const [hh, mm] = at.split(":").map(Number);
  if (hh === undefined || mm === undefined) return at;
  return `${hh % 12 || 12}:${String(mm).padStart(2, "0")} ${hh < 12 ? "AM" : "PM"}`;
}

/** "3:40 PM" on the same Eastern day as `from`, or "4:10 AM tomorrow", or "10:40 AM Monday" further out. */
export function nextCheckLabel(from: number): string | null {
  const next = nextCheckAfter(from);
  if (next === null) return null;
  const clock = clockLabel(easternClock(next));
  const today = easternDay(from);
  const day = easternDay(next);
  if (day === today) return clock;
  if (day === nextDay(today)) return `${clock} tomorrow`;
  return `${clock} ${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" })}`;
}

/**
 * When the server reads the wage requests (permtracker-sweep@pwd-pending.timer, pwd-active.timer, pwd-evening.timer):
 * every open one at 5:40 AM every day, every open one through where DOL is deciding each hour from 8:10 AM to 7:10 PM
 * every day (weekdays only until Dec 19 2026, when DOL worked a Saturday), and every open one again at 8 PM.
 * The weekly read of every one (Sundays 6:40 AM) is left out: Saturday's work has already arrived at 5:40.
 * sweepSchedule.test.ts holds this to the timer files.
 */
export const WAGE_CHECKS: readonly CaseCheck[] = [
  { at: "05:40", weekdays: false },
  ...Array.from({ length: 12 }, (_, i) => ({ at: `${String(8 + i).padStart(2, "0")}:10`, weekdays: false })),
  { at: "20:00", weekdays: false },
];

/** About how long after a read starts the pages show what it found. */
const READ_SHOWS_MS = 30 * 60_000;

/**
 * The read that makes a DOL day's wage count whole: 5:40 AM the next morning, before DOL's day turns at 7 AM, so what
 * it finds is dated to the day before (src/lib/dolDay.ts).
 */
export function wageDayWholeAt(day: string): number | null {
  return easternInstant(nextDay(day), WAGE_CHECKS[0]!.at);
}

/** Whether the pages already show a DOL day's whole wage count at `now`. */
export function wageDayWhole(day: string, now: number): boolean {
  const at = wageDayWholeAt(day);
  return at !== null && now >= at + READ_SHOWS_MS;
}

/**
 * The daytime pass (permtracker-sweep@case-status-active.timer, since Nov 19 2026): every 15 minutes every day (weekdays
 * only until Dec 19 2026) from 7 AM to 7:45 PM Eastern, it reads the pending cases DOL is deciding now, so the day's counts rise through the day
 * between the full reads above. sweepSchedule.test.ts holds this to the timer file.
 */
export const DAYTIME_CHECKS = { first: "07:00", last: "19:45", everyMinutes: 15, weekdays: false } as const;

/** Whether a daytime read is due within the quarter hour at `ms`: between 7 AM and 8 PM Eastern. */
export function daytimeChecksRunning(ms: number): boolean {
  if (DAYTIME_CHECKS.weekdays && !isWeekday(easternDay(ms))) return false;
  const minutes = (hhmm: string) => {
    const [h, m] = hhmm.split(":").map(Number);
    return (h ?? 0) * 60 + (m ?? 0);
  };
  const now = minutes(easternClock(ms));
  return now >= minutes(DAYTIME_CHECKS.first) && now < minutes(DAYTIME_CHECKS.last) + DAYTIME_CHECKS.everyMinutes;
}

const COUNT_WORDS = ["no", "once", "twice", "three times", "four times", "five times", "six times"] as const;

/** "7 AM" for "07:00", "7:45 PM" for "19:45": a time on the hour without its minutes, for prose. */
export function proseClock(at: string): string {
  return clockLabel(at).replace(":00 ", " ");
}

/** "a", "a and b", "a, b and c". */
function joinAnd(items: readonly string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * The schedule in words, for an article to print after "It re-checks the undecided ones against DOL": every full read
 * from CASE_CHECKS, the weekday ones apart, then the daytime reads. Typed by hand, the articles said "three times a
 * day" for three weeks after the 8:10 PM read was added (Nov 11 2026).
 */
export function caseChecksSentence(): string {
  const daily = CASE_CHECKS.filter((c) => !c.weekdays).map((c) => proseClock(c.at));
  const weekdays = CASE_CHECKS.filter((c) => c.weekdays).map((c) => proseClock(c.at));
  const n = CASE_CHECKS.length;
  const times = `${weekdays.length ? "up to " : ""}${COUNT_WORDS[n] ?? `${n} times`} a day`;
  const when = [daily.length ? `at ${joinAnd(daily)} every day` : "", weekdays.length ? `at ${joinAnd(weekdays)} on weekdays` : ""]
    .filter(Boolean)
    .join(", and ");
  const daytime = DAYTIME_CHECKS.weekdays ? "On weekdays it also reads" : "It also reads";
  return (
    `${times}: ${when}, Eastern time. ` +
    `${daytime} the cases DOL is deciding now every ${DAYTIME_CHECKS.everyMinutes} minutes from ` +
    `${proseClock(DAYTIME_CHECKS.first)} to ${proseClock(DAYTIME_CHECKS.last)}.`
  );
}

/** "three or four times a day": the reads on a weekend day and on a weekday, from CASE_CHECKS (each one walks for new filings). */
export function caseChecksPerDay(): string {
  const weekend = CASE_CHECKS.filter((c) => !c.weekdays).length;
  const weekday = CASE_CHECKS.length;
  const word = (n: number) => (COUNT_WORDS[n] ?? `${n} times`).replace(/ times$/, "");
  return weekend === weekday ? `${COUNT_WORDS[weekday] ?? `${weekday} times`} a day` : `${word(weekend)} or ${word(weekday)} times a day`;
}
