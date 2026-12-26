/**
 * Today's PERM decisions so far, with the time of the read, and the last whole DOL working day beside them: the one
 * reading the homepage, the PERM board, the month pages and the daily pages print (U1 stage 4).
 *
 * OWNS: folding one DOL day's moves into certified, denied and withdrawn, overall and by filing month, by the change
 * feed's own rule (`outcomeOf` over canonical statuses, the rule `summariseDay` counts a day's list by, so a day's
 * page and this reading can't give the day two numbers); the words every surface puts on the reading ("So far today,
 * as of 2:47 PM ET"); and whether a filing month started on the day. The read itself is src/lib/db/todaySoFar.ts.
 *
 * WHY ONE READING. Before, the homepage printed the last whole day from the daily series (withheld until 7 AM the next
 * morning), the daily page counted today's list, and a month page printed its morning census: at 2:47 PM on Dec 1
 * 2026 three pages gave three different answers to "what did DOL decide today".
 *
 * Plain module, so the unit project tests it and client parts can import it.
 */

import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { outcomeOf } from "@/lib/dailyUpdate";
import { START_JUMP } from "@/lib/monthStart";
import { isDolWorkday } from "@/lib/pulseStats";
import { clockLabel, dayFromNumber, dayNumber, easternDay } from "@/lib/time";
import { monthDay, weekdayName } from "@convex/lib/months";
import { dolClosedName } from "@convex/lib/perm/dates/closings";

/** One group of a day's PERM moves: from one status to another, for cases filed in one month. */
export interface DayMove {
  from: string;
  to: string;
  /** The filing month, "YYYY-MM", or null when the case carries no filing day. */
  month: string | null;
  n: number;
}

export interface Outcomes {
  certified: number;
  denied: number;
  withdrawn: number;
  /** All three together. */
  decided: number;
}

export interface DayTally {
  /** The DOL day, "YYYY-MM-DD". */
  day: string;
  counts: Outcomes;
  /** The same counts by filing month, "YYYY-MM". */
  byMonth: Readonly<Record<string, Outcomes>>;
}

export interface TodaySoFar {
  /** The clock the reading was taken at, epoch ms: what "today" and "so far" are said against. */
  now: number;
  /** The DOL day in progress (7 AM Eastern to 7 AM the next morning), "YYYY-MM-DD". */
  day: string;
  /** What DOL decided in it so far; null before the day's first read. */
  today: DayTally | null;
  /** When the newest read of DOL's record finished, epoch ms; null when none is on record. */
  asOf: number | null;
  /** DOL's last whole working day before it. */
  last: DayTally | null;
}

const zero = (): Outcomes => ({ certified: 0, denied: 0, withdrawn: 0, decided: 0 });

/** How far back the last whole working day is looked for: past the longest run of closed days (a holiday weekend). */
const LOOKBACK_DAYS = 10;

/**
 * DOL's newest working day before `day`: the last whole day every board's today reading sets beside today. `works` is
 * the work's own rule for a day, for the one line that runs through an ordered closing (isLcaWorkday).
 */
export function lastWorkdayBefore(day: string, works: (iso: string) => boolean = isDolWorkday): string | null {
  for (let i = 1; i <= LOOKBACK_DAYS; i++) {
    const d = dayFromNumber(dayNumber(day) - i);
    if (works(d)) return d;
  }
  return null;
}

/** One DOL day's moves, counted the way the day's own page counts its list. */
export function tallyDay(day: string, moves: readonly DayMove[]): DayTally {
  const counts = zero();
  const byMonth: Record<string, Outcomes> = {};
  for (const m of moves) {
    const outcome = outcomeOf("perm", canonicalStatus(m.from), canonicalStatus(m.to));
    if (!outcome || !(m.n > 0)) continue;
    counts[outcome] += m.n;
    counts.decided += m.n;
    if (m.month) {
      const row = (byMonth[m.month] ??= zero());
      row[outcome] += m.n;
      row.decided += m.n;
    }
  }
  return { day, counts, byMonth };
}

/** A filing month's counts on a day: zeros when DOL decided none of its cases. */
export function monthOutcomes(tally: DayTally | null, month: string): Outcomes {
  return tally?.byMonth[month] ?? zero();
}

/** "Monday, Nov 30". */
export function dayName(iso: string): string {
  return `${weekdayName(iso) ?? ""}, ${monthDay(iso) ?? iso}`.replace(/^, /, "");
}

/** "So far today", or "So far on Monday, Nov 30" before 7 AM, while DOL's day is still yesterday's. */
export function soFarHeading(t: Pick<TodaySoFar, "day">, now: number): string {
  return easternDay(now) === t.day ? "So far today" : `So far on ${dayName(t.day)}`;
}

/** "So far today, as of 2:47 PM ET": the heading and the time of the read the counts come from. */
export function soFarLabel(t: Pick<TodaySoFar, "day" | "asOf">, now: number): string {
  const head = soFarHeading(t, now);
  return t.asOf === null ? head : `${head}, as of ${clockLabel(t.asOf)}`;
}

/**
 * "DOL is closed today, Saturday.", or null on a day it works. A closed day's reading leads with the last working day:
 * "0 decided today so far" reads as a stall when nobody was at work. What came out anyway is said with its count.
 * `works` is the work's own rule for a day (isLcaWorkday for LCAs).
 */
export function closedLine(day: string, came: number, now: number, works: (iso: string) => boolean = isDolWorkday): string | null {
  if (works(day)) return null;
  const name = dolClosedName(day);
  const why = name === null ? `, ${weekdayName(day) ?? day}` : name.startsWith("Day off") ? " by executive order" : ` for ${name}`;
  const closed = easternDay(now) === day ? `DOL is closed today${why}.` : `DOL was closed on ${dayName(day)}.`;
  return came > 0 ? `${closed} ${came.toLocaleString("en-US")} still came out.` : closed;
}

/** "Monday, Nov 30, the whole day": the last whole working day, said so it isn't read as today. */
export function lastLabel(last: Pick<DayTally, "day">): string {
  return `${dayName(last.day)}, the whole day`;
}

/**
 * The day a filing month started, when our record holds it: the first of today and the last whole day on which DOL
 * decided START_JUMP or more of its cases, certified or denied (withdrawals are the employer's), the rule the past-day
 * census dates every start by. Null when neither day reaches it.
 */
export function startedOn(month: string, t: TodaySoFar | null): { day: string; decided: number; soFar: boolean } | null {
  if (!t) return null;
  const dol = (x: Outcomes) => x.certified + x.denied;
  const last = t.last ? dol(monthOutcomes(t.last, month)) : 0;
  if (t.last && last >= START_JUMP) {
    const today = t.today ? dol(monthOutcomes(t.today, month)) : 0;
    return { day: t.last.day, decided: last + today, soFar: t.today !== null && today > 0 };
  }
  const today = t.today ? dol(monthOutcomes(t.today, month)) : 0;
  return t.today && today >= START_JUMP ? { day: t.today.day, decided: today, soFar: true } : null;
}

/**
 * "DOL started April 2026 today: 45 of its cases certified or denied so far, as of 2:47 PM ET." Said in place of the
 * forecast the moment our record sees the start, so the forecast never reads stale while the month moves.
 */
export function startedSentence(monthLabel: string, s: { day: string; decided: number; soFar: boolean }, t: Pick<TodaySoFar, "day" | "asOf">, now: number): string {
  const n = s.decided.toLocaleString("en-US");
  const when = easternDay(now) === s.day ? "today" : `on ${dayName(s.day)}`;
  const so = s.soFar && t.asOf !== null ? ` so far, as of ${clockLabel(t.asOf)}` : "";
  return `DOL started ${monthLabel} ${when}: ${n} of its cases certified or denied${so}.`;
}
