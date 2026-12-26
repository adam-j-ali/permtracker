/**
 * The H-1B LCA board's rules (/lca-cases, U1 stage 4): what DOL decided today and on each day, what it decided in each
 * period, how long the LCAs it certified had waited, and whether it kept up with new filings, all from our check of
 * DOL's case-status service (lca_case_status and its moves, lca_case_events). The reads are src/lib/db/lcaBoard.ts;
 * where DOL is in the line is the wage request line's own rule (`lineFromDays`, src/lib/pwdLine.ts), and the filing
 * months are the wage request board's (src/lib/pwdBoardMonths.ts).
 *
 * OWNS: the day an LCA's move is dated by, folding the check's moves into days by outcome, today's reading and the
 * words on it, the wait in DOL working days, the first month the record holds whole, and the in-and-out spans.
 *
 * THE DAY A MOVE IS DATED BY. DOL issues LCA certifications in one batch early each working morning, before our
 * check's daily pass reads them (about 5:48 AM Eastern). The Saturday and Thanksgiving morning passes in November 2026
 * found none certified and the Monday passes found a whole day's, and the batches read on Sep 15, 21 and 30 2026 carry
 * those same days as their decision dates in DOL's published file (119 of 120 sampled). So a move is dated by the
 * Eastern calendar day our check saw it, never by the PERM rule's 7 AM DOL day (src/lib/dolDay.ts), which would date a
 * Monday batch Sunday. A withdrawal an employer makes during a day is seen the next morning and dated then.
 *
 * Plain module, so the unit project tests it.
 */

import type { ActivityDay } from "@/lib/activityStats";
import { decidedSpan, SPAN_MIN_DECISIONS } from "@/lib/board";
import type { BarCompare, BoardBar, BoardGrain } from "@/lib/boardMonths";
import { formatInt } from "@/lib/format";
import { countBusinessDays, isBusinessDay } from "@/lib/perm";
import type { FlowSpan } from "@/lib/pwdNow";
import { periodLabel, periodOf, sameTimeLastYear, shiftPeriod, type Period } from "@/lib/search/periods";
import { clockLabel, dayFromNumber, dayNumber, easternDay } from "@/lib/time";
import { isLcaWorkday } from "@/lib/perm";
import { closedLine, dayName, lastWorkdayBefore } from "@/lib/todaySoFar";
import { monthDay } from "@convex/lib/months";

export type LcaOutcome = "certified" | "denied" | "withdrawn";

/** One group of the check's moves out of IN PROCESS: the instant it was seen, the new status, how many. */
export interface LcaMoveRow {
  t: number;
  to: string;
  n: number;
}

/** One day of LCAs out of DOL's line, by outcome: the decisions series' own shape (src/lib/activityStats.ts). */
export type LcaDay = ActivityDay;

/** The day an LCA's move is dated by: the Eastern calendar day our check saw it (see the header). */
export function lcaDayOf(ms: number): string {
  return easternDay(ms);
}

/** What a final LCA status means for the line. DOL's file prints a certification later withdrawn as one status. */
export function lcaOutcome(status: string): LcaOutcome | null {
  const s = status.trim().toUpperCase();
  if (s === "CERTIFIED") return "certified";
  if (s === "DENIED") return "denied";
  if (s === "WITHDRAWN" || s === "CERTIFIED - WITHDRAWN" || s === "CERTIFIED-WITHDRAWN") return "withdrawn";
  return null;
}

const zeroDay = (date: string): LcaDay => ({ date, total: 0, certified: 0, denied: 0, withdrawn: 0 });

/**
 * The check's moves folded into days, every day from the first move's to `through` (the newest day it read). The pass
 * runs every morning, weekends too, so a day with no move is a day nothing left the line: a zero, never a gap.
 */
export function lcaDays(rows: readonly LcaMoveRow[], through: string | null): LcaDay[] {
  const byDay = new Map<string, LcaDay>();
  for (const r of rows) {
    const kind = lcaOutcome(String(r.to ?? ""));
    const n = Number(r.n);
    if (!kind || !(n > 0) || !Number.isFinite(Number(r.t))) continue;
    const date = lcaDayOf(Number(r.t));
    const d = byDay.get(date) ?? zeroDay(date);
    d[kind] += n;
    d.total += n;
    byDay.set(date, d);
  }
  const seen = [...byDay.keys()].sort();
  const first = seen[0];
  if (!first) return [];
  const last = through && through > seen.at(-1)! ? through : seen.at(-1)!;
  const out: LcaDay[] = [];
  for (let n = dayNumber(first); n <= dayNumber(last); n++) {
    const date = dayFromNumber(n);
    out.push(byDay.get(date) ?? zeroDay(date));
  }
  return out;
}

/**
 * The days a period of decisions can be counted from: from the first whole month the record holds, so a month the
 * check started partway through is left out rather than drawn short (the check's first move was Sep 2 2026).
 */
export function wholeMonthDays(days: readonly LcaDay[]): LcaDay[] {
  const first = days[0]?.date;
  if (!first) return [];
  if (first.endsWith("-01")) return [...days];
  const [y, m] = first.split("-").map(Number);
  const next = new Date(Date.UTC(y!, m!, 1)).toISOString().slice(0, 10);
  return days.filter((d) => d.date >= next);
}

/**
 * The decided bars with a period still running set against the same number of DOL working days of the other period,
 * from its first day. The board's shared rule (decidedBars, src/lib/boardMonths.ts) cuts the other period to the same
 * number of calendar days, and LCAs move only on working days: on Tuesday Dec 1 2026 that set Dec 1's 1,356 against
 * Sunday Nov 1's one LCA, "+135500%". A period whose other one the record doesn't hold whole keeps no comparison.
 */
export function workdayRunning(bars: readonly BoardBar[], days: readonly LcaDay[], grain: BoardGrain): BoardBar[] {
  const first = days[0]?.date;
  const byDate = new Map(days.map((d) => [d.date, d.total]));
  const against = (other: Period, workdays: number): BarCompare | null => {
    if (!first || other.start < first || workdays < 1) return null;
    let n = 0;
    let total = 0;
    let end = other.start;
    for (let d = dayNumber(other.start); d <= dayNumber(other.end) && n < workdays; d++) {
      const date = dayFromNumber(d);
      if (!byDate.has(date)) return null;
      total += byDate.get(date)!;
      end = date;
      if (isBusinessDay(date)) n++;
    }
    return { label: periodLabel({ grain: "range", start: other.start, end }), total };
  };
  return bars.map((b) => {
    if (!b.current || !b.through) return b;
    const p = periodOf(b.key, grain);
    const workdays = countBusinessDays(p.start, b.through);
    return { ...b, previous: against(shiftPeriod(p, -1), workdays), lastYear: against(sameTimeLastYear(p), workdays) };
  });
}

/**
 * When the board's count was read: the check's newest pass, or a move it saw later that same Eastern day (a reader's
 * own lookup re-reads one LCA, and the move is dated that day), so the time a count is said "as of" is never older
 * than a move inside it. On Wed Dec 2 2026 the morning pass finished at 5:52 AM and three certifications came in at
 * 9:15 AM. Null with no pass on record.
 */
export function lcaReadAt(asOf: number | null, moves: readonly LcaMoveRow[]): number | null {
  if (asOf === null) return null;
  const day = lcaDayOf(asOf);
  let at = asOf;
  for (const m of moves) {
    const t = Number(m.t);
    if (t > at && lcaDayOf(t) === day) at = t;
  }
  return at;
}

export interface LcaToday {
  /** The clock the reading was taken at, epoch ms. */
  now: number;
  /** The Eastern day of `now`. */
  day: string;
  /** When the newest pass of our check finished, epoch ms; null when none is on record. */
  asOf: number | null;
  /** The day's batch, once the morning pass has read it; null before. */
  today: LcaDay | null;
  /** DOL's last working day before today. Null when the record doesn't hold it, never an older day in its place. */
  last: LcaDay | null;
}

export function lcaToday(days: readonly LcaDay[], asOf: number | null, now: number): LcaToday {
  const day = easternDay(now);
  const byDate = new Map(days.map((d) => [d.date, d]));
  // The morning pass has read today's batch once our check's newest pass is today's.
  const read = asOf !== null && easternDay(asOf) === day;
  const want = lastWorkdayBefore(day, isLcaWorkday);
  return {
    now,
    day,
    asOf,
    today: read ? (byDate.get(day) ?? zeroDay(day)) : null,
    last: want ? (byDate.get(want) ?? null) : null,
  };
}

/** The today figure in words: its label, the number, the note under it, and the last whole day to set beside it. */
export function lcaTodayText(r: LcaToday): { label: string; value: string; note: string; last: string | null } {
  const last = r.last;
  const closed = closedLine(r.day, r.today?.total ?? 0, r.now, isLcaWorkday);
  if (closed && last) {
    return {
      label: `Decided ${monthDay(last.date) ?? last.date}`,
      value: formatInt(last.total),
      note: `${formatInt(last.certified)} certified, ${dayName(last.date)}. ${closed}`,
      last: null,
    };
  }
  if (r.today) {
    const t = r.today;
    return {
      label: "Decided today",
      value: formatInt(t.total),
      note: `${formatInt(t.certified)} certified, in DOL's morning batch${r.asOf !== null ? `, read at ${clockLabel(r.asOf)}` : ""}.`,
      last: last ? `${dayName(last.date)}: ${formatInt(last.total)}` : null,
    };
  }
  return {
    label: last ? `Decided ${monthDay(last.date) ?? last.date}` : "Decided today",
    value: last ? formatInt(last.total) : "Not read yet",
    note: last
      ? `${formatInt(last.certified)} certified, ${dayName(last.date)}. Today's morning batch hasn't been read yet.`
      : "Today's morning batch hasn't been read yet.",
    last: null,
  };
}

/** One group of the filing days behind a day's certifications: the instant seen, the filing day, how many. */
export interface LcaWaitRow {
  t: number;
  f: string;
  n: number;
}

/** How long the LCAs DOL certified on one day had waited. */
export interface LcaWait {
  /** The day DOL certified them. */
  date: string;
  n: number;
  /** The middle filing day, and the filing days a tenth and nine tenths of the way through (decidedSpan's positions). */
  middle: string;
  from: string;
  to: string;
  /** DOL working days from the middle filing day to the day certified. */
  workdays: number;
}

/**
 * DOL working days after `from`, up to and including `to`: Monday to Friday, federal holidays left out, by the PERM
 * logic's own business-day count (the board's estimate adds working days by the same rule, addBusinessDays).
 */
export function workdaysAfter(from: string, to: string): number {
  return to <= from ? 0 : countBusinessDays(dayFromNumber(dayNumber(from) + 1), to);
}

/**
 * Each day's certifications by how long they waited, oldest day first. A day with fewer than SPAN_MIN_DECISIONS
 * certified (a weekend's stray, a holiday) says nothing about the wait and is left out.
 */
export function lcaWaits(rows: readonly LcaWaitRow[]): LcaWait[] {
  const byDay = new Map<string, string[]>();
  for (const r of rows) {
    const n = Number(r.n);
    if (!(n > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.f))) continue;
    const date = lcaDayOf(Number(r.t));
    const list = byDay.get(date) ?? [];
    for (let i = 0; i < n; i++) list.push(String(r.f));
    byDay.set(date, list);
  }
  const out: LcaWait[] = [];
  for (const date of [...byDay.keys()].sort()) {
    const span = decidedSpan(byDay.get(date)!);
    if (!span || span.n < SPAN_MIN_DECISIONS) continue;
    out.push({ date, n: span.n, middle: span.middle, from: span.from, to: span.to, workdays: workdaysAfter(span.middle, date) });
  }
  return out;
}

/**
 * Is DOL keeping up: what left the line against what was filed, on the newest whole day DOL certified any and over the
 * newest seven whole days, the wage request board's two spans (catchingUp in src/lib/pwdNow.ts) read from the LCA days.
 * `today` is left out: its filings are still coming in, so set against the morning's batch it would read as gaining.
 */
export function lcaFlow(
  days: readonly LcaDay[],
  filedByDay: readonly (readonly [string, number])[],
  today: string,
): { day: FlowSpan; week: FlowSpan } | null {
  const filed = new Map(filedByDay);
  const whole = days.filter((d) => d.date < today);
  const worked = [...whole].reverse().find((d) => d.certified > 0);
  if (!worked) return null;
  const span = (list: readonly LcaDay[]): FlowSpan => ({
    from: list[0]!.date,
    to: list.at(-1)!.date,
    out: list.reduce((a, d) => a + d.total, 0),
    issued: list.reduce((a, d) => a + d.certified, 0),
    withdrawn: list.reduce((a, d) => a + d.withdrawn, 0),
    filed: list.reduce((a, d) => a + (filed.get(d.date) ?? 0), 0),
  });
  return { day: span([worked]), week: span(whole.slice(-7)) };
}
