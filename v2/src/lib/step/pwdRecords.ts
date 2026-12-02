/**
 * The wage request step page's two records (/pwd-cases), packed for its period picker (src/lib/step/record.ts). PERM
 * wage requests only, as the board counts them.
 *
 *   decided  determinations issued: DOL's published files by the month DOL decided them, through the files' last whole
 *            month (src/lib/pwdBoardMonths.ts `lastWholeMonth`); our daily check by day after that
 *            (perm_docs['pwd_day_queue']), each day from its first row to its last, a day it didn't split by kind
 *            never read as a count. The last whole day is the reading's own (src/lib/pwdToday.ts), so the strip and a
 *            picked day agree.
 *   filed    requests filed: the census's filing months (DOL's case-status service) from the first busy one, the rule
 *            the board's filing bars start by (src/lib/filingMonths.ts `chartMonths`); our check's days after, from
 *            the first month they hold whole.
 *
 * Plain module, so the unit project tests it; src/lib/db/stepPwd.ts reads its inputs.
 */

import { isWorkday } from "@/lib/decisionPeriods";
import { chartMonths } from "@/lib/filingMonths";
import type { PwdQueueDay, PwdQueueDoc, WaitTrend } from "@/lib/pwdNow";
import { lastWholeMonth } from "@/lib/pwdBoardMonths";
import type { PwdDayTally, PwdTodaySoFar } from "@/lib/pwdToday";
import { dayFromNumber, dayNumber } from "@/lib/time";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

import { packSeries, type SeriesWire } from "./record";

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const nextMonthStart = (day: string) => `${monthFromIndex(monthIndex(day.slice(0, 7)) + 1)}-01`;
const maxDay = (a: string, b: string) => (a > b ? a : b);

export interface PwdRecordsInput {
  /** DOL's day today, Eastern. */
  today: string;
  queue: PwdQueueDoc | null;
  trend: WaitTrend | null;
  /** The census's filing months, PERM wage requests (the live summary's byMonth). */
  filedMonths: readonly { month: string; total: number; pending: number }[];
  reading: PwdTodaySoFar | null;
  /**
   * The whole daily record (perm_docs['pwd_day_history']): the same count by day as the 28-day check, kept from early
   * September 2026, so a month the check no longer reaches is still held. The check's own day wins where both hold it.
   */
  history?: readonly PwdQueueDay[] | null;
}

export interface PwdRecords {
  decided: SeriesWire | null;
  filed: SeriesWire | null;
  /** The same weekday a week before the last whole day, from our check, for the strip. */
  weekBefore: PwdDayTally | null;
}

export function pwdRecords({ today, queue, trend, filedMonths, reading, history }: PwdRecordsInput): PwdRecords {
  return {
    decided: decided(today, queue, trend, reading, history ?? null),
    filed: filed(today, queue, filedMonths, reading),
    weekBefore: weekBefore(today, queue, reading),
  };
}

/** The whole record's days, then the 28-day check's over them: the check's day wins where both hold it. */
function decidedDays(queue: PwdQueueDoc | null, history: readonly PwdQueueDay[] | null): PwdQueueDay[] {
  const byDate = new Map<string, PwdQueueDay>();
  for (const d of history ?? []) byDate.set(d.date, d);
  for (const d of queue?.days ?? []) byDate.set(d.date, d);
  return [...byDate.values()];
}

function decided(
  today: string,
  queue: PwdQueueDoc | null,
  trend: WaitTrend | null,
  reading: PwdTodaySoFar | null,
  history: readonly PwdQueueDay[] | null,
): SeriesWire | null {
  const lastFileMonth = trend ? lastWholeMonth(trend.filesThrough) : null;
  const files = new Map((trend?.months ?? []).filter((m) => !lastFileMonth || `${m.m}-01` <= lastFileMonth).map((m) => [m.m, m.n]));
  const days = decidedDays(queue, history).filter((d) => d.date < today).sort((a, b) => a.date.localeCompare(b.date));
  const byDay = new Map(days.map((d) => [d.date, d]));
  const checkFrom = days[0]?.date ?? null;
  const checkTo = days.at(-1)?.date ?? null;
  const lastRead = reading?.last && reading.last.day < today ? reading.last : null;
  const firstFile = [...files.keys()].sort()[0];
  const first = firstFile ? `${firstFile}-01` : checkFrom ? `${checkFrom.slice(0, 7)}-01` : null;
  const last = [checkTo, lastRead?.day].filter((d): d is string => !!d).sort().at(-1) ?? null;
  if (!first) return null;
  const dayFrom = lastFileMonth ? maxDay(nextMonthStart(lastFileMonth), first) : first;
  return packSeries({
    key: "decided",
    width: 1,
    first,
    last,
    dayFrom,
    workdays: true,
    monthOn: (ym) => (files.has(ym) ? [files.get(ym)!] : null),
    valueOn: (day) => {
      if (lastRead && day === lastRead.day) return [lastRead.counts.issued];
      if (!checkFrom || !checkTo || day < checkFrom || day > checkTo) return null;
      const row = byDay.get(day);
      if (!row) return [0];
      return row.issued === undefined ? null : [row.issued];
    },
    soFar:
      reading?.today && reading.asOf !== null && reading.day === today
        ? { day: today, asOf: reading.asOf, values: [reading.today.counts.issued], sameHour: [] }
        : null,
  });
}

function filed(
  today: string,
  queue: PwdQueueDoc | null,
  months: PwdRecordsInput["filedMonths"],
  reading: PwdTodaySoFar | null,
): SeriesWire | null {
  const busy = chartMonths(months, Number.MAX_SAFE_INTEGER);
  const census = new Map(busy.map((m) => [m.month, m.total]));
  const days = new Map(queue?.filedByDay ?? []);
  const firstDay = [...days.keys()].sort()[0] ?? null;
  const firstMonth = busy[0] ? `${busy[0].month}-01` : null;
  const first = firstMonth ?? firstDay;
  if (!first || !queue) return null;
  const asOf = queue.asOf < today ? queue.asOf : today;
  const last = addDays(asOf, -1);
  // The days start with the first month they hold whole.
  const dayFrom = maxDay(firstDay ? (firstDay.endsWith("-01") ? firstDay : nextMonthStart(firstDay)) : nextMonthStart(last), `${first.slice(0, 7)}-01`);
  if (last < first) return null;
  return packSeries({
    key: "filed",
    width: 1,
    first,
    last,
    dayFrom,
    workdays: false,
    monthOn: (ym) => (census.has(ym) ? [census.get(ym)!] : null),
    // A day inside the days our check counts filings for, with no row, had none filed.
    valueOn: (day) => (firstDay && day >= firstDay ? [days.get(day) ?? 0] : null),
    soFar:
      queue.asOf === today && reading?.asOf
        ? { day: today, asOf: reading.asOf, values: [days.get(today) ?? 0], sameHour: [] }
        : null,
  });
}

function weekBefore(today: string, queue: PwdQueueDoc | null, reading: PwdTodaySoFar | null): PwdDayTally | null {
  const last = reading?.last && reading.last.day < today ? reading.last.day : null;
  if (!last) return null;
  const day = addDays(last, -7);
  const row = isWorkday(day) ? queue?.days.find((d) => d.date === day) : undefined;
  if (!row || row.issued === undefined) return null;
  const withdrawn = row.withdrawn ?? 0;
  return { day, counts: { issued: row.issued, withdrawn, other: row.other ?? Math.max(0, row.n - row.issued - withdrawn), decided: row.n } };
}
