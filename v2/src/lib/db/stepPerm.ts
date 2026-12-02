import "server-only";

import { decidedOn, isWorkday } from "@/lib/decisionPeriods";
import { sameTimeOn } from "@/lib/dolDay";
import { softFail } from "@/lib/softRead";
import { packSeries, type SeriesWire } from "@/lib/step/record";
import { tallyDay, type DayTally, type TodaySoFar } from "@/lib/todaySoFar";
import { dayFromNumber, dayNumber } from "@/lib/time";

import { getActivitySeries } from "./activity";
import { getPermDayMoves } from "./changes";
import { getFilingsByDay } from "./filingsByDay";

/**
 * The PERM step page's two records, packed for its period picker (src/lib/step/record.ts): decisions by DOL's day
 * (DOL's file, then our daily check, by src/lib/decisionPeriods.ts's rule) and filings by day (perm_docs
 * ['filings_by_day']). Both are carried day by day from Jan 1 two years back and as whole months before that.
 *
 * ONE COUNT FOR A DAY. The last whole day and the same weekday a week before it are counted from today's reading's own
 * rule (src/lib/todaySoFar.ts), so the strip's "last full day" and a picked day never give one day two numbers. Today
 * so far is set beside the working day before and the same weekday a week back, each counted to the same time of day.
 */

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const values = (t: { certified: number; denied: number; withdrawn: number }) => [t.certified, t.denied, t.withdrawn];

/** The first day a step record carries day by day: Jan 1 two years before `today`'s year. */
export const dayFromFor = (today: string) => `${Number(today.slice(0, 4)) - 2}-01-01`;

export interface PermStep {
  today: string;
  decided: SeriesWire | null;
  filed: SeriesWire | null;
  /** The same weekday a week before the last whole day, counted whole, for the strip. */
  weekBefore: DayTally | null;
}

/** A day's moves tallied by the reading's rule, to `until` when given; null when the read fails. */
async function tallyOf(day: string, until?: number): Promise<DayTally | null> {
  const moves = await getPermDayMoves(day, until).catch(softFail(`stepPerm.getPermDayMoves(${day})`, null));
  return moves ? tallyDay(day, moves) : null;
}

export async function getPermStep(reading: TodaySoFar | null, today: string): Promise<PermStep> {
  const lastDay = reading?.last?.day ?? null;
  const weekAgo = addDays(today, -7);
  const asOf = reading?.today && reading.asOf !== null ? reading.asOf : null;
  const until = (day: string) => (asOf === null ? null : sameTimeOn(day, asOf));
  const [series, filings, weekBefore, lastSameHour, weekSameHour] = await Promise.all([
    getActivitySeries().catch(softFail("stepPerm.getActivitySeries", [])),
    getFilingsByDay().catch(softFail("stepPerm.getFilingsByDay", null)),
    lastDay && isWorkday(addDays(lastDay, -7)) ? tallyOf(addDays(lastDay, -7)) : Promise.resolve(null),
    lastDay && until(lastDay) !== null ? tallyOf(lastDay, until(lastDay)!) : Promise.resolve(null),
    isWorkday(weekAgo) && until(weekAgo) !== null ? tallyOf(weekAgo, until(weekAgo)!) : Promise.resolve(null),
  ]);

  // Decisions: the record's rule, with the reading's own counts for the days the strip prints.
  const fileDays = series.find((s) => s.source === "dol-disclosure")?.days ?? [];
  const checkDays = series.find((s) => s.source === "sweep-observed")?.days ?? [];
  const rec = decidedOn(fileDays, checkDays, today);
  const own = new Map<string, number[]>();
  if (reading?.last && reading.last.day < today) own.set(reading.last.day, values(reading.last.counts));
  if (weekBefore) own.set(weekBefore.day, values(weekBefore.counts));
  const decidedLast = [rec.last, ...own.keys()].filter((d): d is string => !!d).sort().at(-1) ?? null;
  const decidedFirst = rec.first ?? [...own.keys()].sort()[0] ?? null;
  const decided: SeriesWire | null = decidedFirst
    ? packSeries({
        key: "decided",
        width: 3,
        first: decidedFirst,
        last: decidedLast,
        dayFrom: dayFromFor(today) > decidedFirst ? dayFromFor(today) : `${decidedFirst.slice(0, 7)}-01`,
        workdays: true,
        valueOn: (day) => {
          const mine = own.get(day);
          if (mine) return mine;
          const row = rec.on(day);
          return row ? values(row) : null;
        },
        soFar:
          reading?.today && asOf !== null && reading.day === today
            ? {
                day: today,
                asOf,
                values: values(reading.today.counts),
                sameHour: [lastSameHour, weekSameHour]
                  .filter((t): t is DayTally => t !== null)
                  .map((t) => ({ day: t.day, values: values(t.counts) })),
              }
            : null,
      })
    : null;

  // Filings: every calendar day the document holds, a day with no row a day with none filed.
  const perm = filings?.programs.perm.days ?? [];
  const filedFirst = perm[0]?.day ?? null;
  const byDay = new Map(perm.map((d) => [d.day, d.filed]));
  const filedLast = filings ? (filings.asOf <= today ? addDays(filings.asOf, -1) : addDays(today, -1)) : null;
  const filed: SeriesWire | null =
    filings && filedFirst && filedLast && filedLast >= filedFirst
      ? packSeries({
          key: "filed",
          width: 1,
          first: filedFirst,
          last: filedLast,
          dayFrom: dayFromFor(today) > filedFirst ? dayFromFor(today) : `${filedFirst.slice(0, 7)}-01`,
          workdays: false,
          valueOn: (day) => [byDay.get(day) ?? 0],
          // The document counted today: what it holds for today is today so far, none filed yet included.
          soFar:
            filings.asOf === today && filings.computedAt > 0
              ? { day: today, asOf: filings.computedAt, values: [byDay.get(today) ?? 0], sameHour: [] }
              : null,
        })
      : null;

  return { today, decided, filed, weekBefore };
}
