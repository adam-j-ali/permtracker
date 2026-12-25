/**
 * The H-1B LCA step page's two records (/lca-cases), packed for its period picker (src/lib/step/record.ts), from the
 * reads the board already makes (src/lib/db/lcaBoard.ts).
 *
 *   decided  LCAs certified, denied and withdrawn: our check's moves out of IN PROCESS, folded into days by the LCA
 *            board's own rule (src/lib/lcaBoard.ts `lcaDays`: the morning DOL issued its batch, which DOL's file
 *            carries as the decision date). The record opens on the first whole month the moves hold (`wholeMonthDays`,
 *            the board's decided bars' rule) and runs to the day before today; today, once its first pass has read
 *            DOL, is today so far, set beside earlier days counted to the same time of day.
 *   filed    LCAs filed: the census's filing months (DOL's case-status service) from the first busy one, the rule the
 *            board's filing bars start by (src/lib/filingMonths.ts `chartMonths`); the days our check counts after,
 *            from the first day the reads hold, every day from it held (a day with no row had none filed).
 *
 * HOW FAR BACK. Our check began reading LCAs on Sep 3 2026 (the morning pass from Sep 8), so its days start with
 * October 2026. Before them, DOL's files' months (lca_decided_months, FY2008 on, built after each LCA load), so a month,
 * quarter or year back to 2007 can be picked; a day before October 2026 can't. The moves are read DECIDED_MONTHS back, so from late 2027 the record holds
 * the newest thirteen months and a year-earlier comparison still reaches.
 *
 * Plain module, so the unit project tests it.
 */

import { chartMonths } from "@/lib/filingMonths";
import { worksOn } from "@/lib/decisionPeriods";
import { isLcaWorkday } from "@/lib/pulseStats";
import { lcaDayOf, lcaDays, wholeMonthDays, type LcaDay, type LcaMoveRow } from "@/lib/lcaBoard";
import { lastWholeMonth } from "@/lib/pwdBoardMonths";
import { dayFromNumber, dayNumber } from "@/lib/time";
import { lastWorkdayBefore } from "@/lib/todaySoFar";

import { workdayBefore } from "./pick";
import { packSeries, type SeriesWire } from "./record";

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const maxDay = (a: string, b: string) => (a > b ? a : b);
const minDay = (a: string, b: string) => (a < b ? a : b);
const values = (d: Pick<LcaDay, "certified" | "denied" | "withdrawn">) => [d.certified, d.denied, d.withdrawn];

const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "numeric", hourCycle: "h23" });

/** Minutes into its Eastern day an instant falls, by the clock. */
function clockMinutes(ms: number): number {
  const parts = CLOCK.formatToParts(ms);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return n("hour") * 60 + n("minute");
}

export interface LcaRecordsInput {
  /** The Eastern day the reads were taken on. */
  today: string;
  /** Our check's moves out of IN PROCESS (src/lib/db/lcaBoard.ts). */
  moves: readonly LcaMoveRow[];
  /** When our check's newest pass finished, epoch ms; null when unknown. */
  asOf: number | null;
  /** The census's filing months (the live summary's byMonth). */
  filedMonths: readonly { month: string; total: number; pending: number }[];
  /** LCAs filed each day from `filedFrom`. */
  filedByDay: readonly (readonly [string, number])[];
  /** The first day `filedByDay` holds, the first of a month; null when the days weren't read. */
  filedFrom: string | null;
  /**
   * DOL's files' decided LCAs by month (perm_docs['lca_decided_months'], scripts/build_lca_decided_months.py): each
   * month certified, denied and withdrawn, through `through`. Read for the months before our check's first whole one.
   */
  files?: { through: string | null; months: readonly (readonly [string, number, number, number])[] } | null;
}

export interface LcaRecords {
  decided: SeriesWire | null;
  filed: SeriesWire | null;
  /** The same weekday a week before the last full day, whole, for the strip. Null when DOL didn't work it. */
  weekBefore: LcaDay | null;
}

export function lcaRecords(input: LcaRecordsInput): LcaRecords {
  const readDay = input.asOf !== null ? lcaDayOf(input.asOf) : null;
  const days = lcaDays(input.moves, readDay);
  const byDate = new Map(days.map((d) => [d.date, d]));
  return {
    decided: decided(input, readDay, days, byDate),
    filed: filed(input, readDay),
    weekBefore: weekBefore(input.today, byDate),
  };
}

function decided(input: LcaRecordsInput, readDay: string | null, days: readonly LcaDay[], byDate: ReadonlyMap<string, LcaDay>): SeriesWire | null {
  const { today, asOf } = input;
  const whole = wholeMonthDays(days).filter((d) => d.date < today);
  const checkFirst = whole[0]?.date;
  if (!checkFirst) return null;
  const last = whole.at(-1)!.date;
  // DOL's files' months before the check's first whole month, each whole one, never a month the check holds.
  const lastFileMonth = input.files?.through ? lastWholeMonth(input.files.through) : null;
  const fileMonths = new Map(
    (input.files?.months ?? [])
      .filter(([m]) => lastFileMonth !== null && `${m}-01` <= lastFileMonth && `${m}-01` < checkFirst)
      .map(([m, c, d, w]) => [m, [c, d, w]] as const),
  );
  const fileFirst = [...fileMonths.keys()].sort()[0];
  const first = fileFirst ? `${fileFirst}-01` : checkFirst;
  // Today so far: once today's first pass has read DOL. The days a comparison sets beside it are counted to the same
  // time of day: the working day before, the same weekday a week before, and the same weekday a year before.
  const soFar =
    asOf !== null && readDay === today
      ? {
          day: today,
          asOf,
          values: values(byDate.get(today) ?? { certified: 0, denied: 0, withdrawn: 0 }),
          sameHour: [...new Set([workdayBefore(today, "lca"), addDays(today, -7), addDays(today, -364)])]
            .filter((d) => d >= checkFirst && d <= last)
            .sort()
            .map((d) => ({ day: d, values: sameHourOn(input.moves, d, asOf) })),
        }
      : null;
  return packSeries({
    key: "decided",
    width: 3,
    first,
    last,
    dayFrom: checkFirst,
    // DOL certifies LCAs through a day federal offices are closed by order.
    workdays: "lca",
    monthOn: (ym) => fileMonths.get(ym) ?? null,
    valueOn: (day) => {
      const d = byDate.get(day);
      return d && day <= last ? values(d) : null;
    },
    soFar,
  });
}

/** One day's moves seen by the same time of day as `asOf`, by outcome. */
function sameHourOn(moves: readonly LcaMoveRow[], day: string, asOf: number): number[] {
  const until = clockMinutes(asOf);
  const seen = moves.filter((m) => lcaDayOf(m.t) === day && clockMinutes(m.t) <= until);
  return values(lcaDays(seen, day).find((d) => d.date === day) ?? { certified: 0, denied: 0, withdrawn: 0 });
}

function filed(input: LcaRecordsInput, readDay: string | null): SeriesWire | null {
  const { today, filedFrom, asOf } = input;
  const busy = chartMonths(input.filedMonths, Number.MAX_SAFE_INTEGER);
  const census = new Map(busy.map((m) => [m.month, m.total]));
  const firstMonth = busy[0] ? `${busy[0].month}-01` : null;
  const first = firstMonth ?? filedFrom;
  if (!first) return null;
  // A day's filings are whole once it's over and our check has read past it.
  const last = addDays(minDay(readDay ?? today, today), -1);
  if (last < first) return null;
  const byDay = new Map(input.filedByDay);
  const dayFrom = filedFrom ? maxDay(filedFrom, `${first.slice(0, 7)}-01`) : `${addDays(last, 1).slice(0, 7)}-01`;
  return packSeries({
    key: "filed",
    width: 1,
    first,
    last,
    dayFrom,
    workdays: false,
    monthOn: (ym) => (census.has(ym) ? [census.get(ym)!] : null),
    // A day inside the days the reads hold, with no row, had none filed.
    valueOn: (day) => (filedFrom && day >= filedFrom ? [byDay.get(day) ?? 0] : null),
    soFar: asOf !== null && readDay === today && filedFrom ? { day: today, asOf, values: [byDay.get(today) ?? 0], sameHour: [] } : null,
  });
}

function weekBefore(today: string, byDate: ReadonlyMap<string, LcaDay>): LcaDay | null {
  const last = lastWorkdayBefore(today, isLcaWorkday);
  if (!last) return null;
  const day = addDays(last, -7);
  return worksOn(day, "lca") ? (byDate.get(day) ?? null) : null;
}
