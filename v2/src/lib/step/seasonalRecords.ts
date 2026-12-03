/**
 * The seasonal step page's two records for one program (/seasonal-cases: H-2A, H-2B, CW-1, or all three), packed for
 * its period picker (src/lib/step/record.ts), from the reads the board already makes (src/lib/db/seasonalBoard.ts and
 * DOL's files' days, daily_decisions). Applications only, the record DOL's files hold, so the two halves count one thing.
 *
 *   decided  applications certified, denied and withdrawn. DOL's published files by DOL's own decision date, a day held
 *            only where every visa's files cover it (src/lib/seasonalBoard.ts `fileCoverage`); then our check's moves
 *            out of DOL's line, dated by the board's rule (`seasonalDayOf`: a morning pass is the working day before's
 *            work), from the first day the moves' read holds whole to the newest day read. While our check is missing
 *            H-2A applications (`h2aShortFrom`), H-2A's days and all three's end with DOL's files, the board's own rule
 *            for its days: a count without them reads as DOL deciding fewer.
 *   filed    applications filed each day from the board's first filing day, to the day before the read. From the
 *            month our check runs short of H-2A applications, H-2A's days and all three's aren't held.
 *
 * HOW FAR BACK. DOL's files run from Oct 1 2024 to Sep 30 2026 (CW-1's leave July to September 2025 out). Our check's
 * moves begin Oct 2 2026, the day after the files end, but the board reads only the newest MOVE_DAYS of them (36: the
 * moves read past 0.8 s at two months), so the days between the files' end and the read's first whole day aren't
 * counted. No document keeps the whole daily record (the wage request board's `pwd_day_history` is its kind).
 *
 * Plain module, so the unit project tests it.
 */

import type { ActivityDay } from "@/lib/activityStats";
import {
  counts,
  fileCoverage,
  programDays,
  programVisas,
  seasonalDayOf,
  seasonalDays,
  type FileSeries,
  type FormDayRow,
  type LeftOut,
  type SeasonalMoveRow,
  type SeasonalProgram,
} from "@/lib/seasonalBoard";
import { dayFromNumber, dayNumber, easternDay } from "@/lib/time";

import { packSeries, type SeriesWire } from "./record";

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const minDay = (a: string, b: string) => (a < b ? a : b);
const maxDay = (a: string, b: string) => (a > b ? a : b);

const EASTERN_HOUR = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" });

export interface SeasonalRecordsInput {
  program: SeasonalProgram;
  /** The reads' clock, epoch ms. */
  now: number;
  /** The Eastern day of `now`. */
  today: string;
  /** Each visa's days in DOL's files, with the files loaded. */
  files: readonly FileSeries[];
  /** Our check's moves out of DOL's line since `movesFrom`. */
  moves: readonly SeasonalMoveRow[];
  /** The instant the moves' read opens, epoch ms; null when the moves weren't read. */
  movesFrom: number | null;
  /** When our check's newest pass finished, epoch ms; null when unknown. */
  asOf: number | null;
  /** Filings each day by form, from `filedFrom`. */
  filed: readonly FormDayRow[];
  /** The first filing day the reads hold; null when they weren't read. */
  filedFrom: string | null;
  /** The first filing month our check runs short of H-2A applications ("YYYY-MM"), or null. */
  shortFrom: string | null;
}

export interface SeasonalRecords {
  decided: SeriesWire | null;
  filed: SeriesWire | null;
}

export function seasonalRecords(input: SeasonalRecordsInput): SeasonalRecords {
  const short = input.shortFrom && (input.program === "all" || input.program === "h-2a") ? input.shortFrom : null;
  return { decided: decided(input, short), filed: filed(input, short) };
}

const outcomes = (d: Pick<ActivityDay, "certified" | "denied" | "withdrawn">) => [d.certified, d.denied, d.withdrawn];

/**
 * The first day whose moves all fall inside a read opening at `from`: a day's moves are seen from its noon to the next
 * noon (seasonalDayOf), so a day is whole when the read opens no later than its noon.
 */
function firstWholeDay(from: number): string {
  const day = easternDay(from);
  return Number(EASTERN_HOUR.format(from)) < 12 ? day : addDays(day, 1);
}

function decided(input: SeasonalRecordsInput, short: string | null): SeriesWire | null {
  const visas = programVisas(input.program);
  const series = input.files.filter((s) => visas.includes(s.visa));
  // Each visa's covered spans, from its files' names, or its own first and last day when none can be read.
  const spans = series.map((s) => {
    const own = fileCoverage(s.files);
    const dates = s.days.map((d) => d.date).sort();
    return own.length ? own : dates.length ? [{ start: dates[0]!, end: dates.at(-1)! }] : [];
  });
  const filesHeld = series.length === visas.length && spans.every((sp) => sp.length > 0);
  const fileFirst = filesHeld ? spans.map((sp) => sp[0]!.start).sort()[0]! : null;
  const fileEnd = filesHeld ? spans.map((sp) => sp.at(-1)!.end).sort()[0]! : null;
  const byVisa = series.map((s) => new Map(s.days.map((d) => [d.date, d])));
  const fileOn = (day: string): number[] | null => {
    const sum = [0, 0, 0];
    for (let i = 0; i < series.length; i++) {
      if (!spans[i]!.some((sp) => day >= sp.start && day <= sp.end)) return null;
      const d = byVisa[i]!.get(day);
      if (d) outcomes(d).forEach((v, j) => (sum[j]! += v));
    }
    return sum;
  };

  // Our check's days: applications only, from the first day the read holds whole to the newest day read. None for H-2A
  // or all three while it's short of H-2A applications, the board's own rule for its days: on Dec 2 2026, with the
  // shortfall dated December, it counted 306 H-2A applications certified in November against 1,370 in DOL's file for
  // November 2025, so the applications it lacks were being decided well before the month the rule names.
  const readDay = input.asOf !== null ? seasonalDayOf(input.asOf) : null;
  const checkTo = readDay && !short ? minDay(readDay, addDays(input.today, -1)) : null;
  const checkFrom = input.movesFrom !== null ? maxDay(firstWholeDay(input.movesFrom), fileEnd ? addDays(fileEnd, 1) : "0000-01-01") : null;
  const checkUsed = checkFrom !== null && checkTo !== null && checkTo >= checkFrom;
  const apps = checkUsed ? input.moves.filter((m) => counts(m.code, input.program, ["application"])) : [];
  const checkDays = new Map(checkUsed ? seasonalDays(apps, input.program, readDay).map((d) => [d.date, d]) : []);
  const checkLast = checkUsed ? checkTo : null;

  const first = fileFirst ?? checkFrom;
  const last = checkLast ?? fileEnd;
  if (!first || !last || last < first) return null;
  return packSeries({
    key: "decided",
    width: 3,
    first,
    last,
    dayFrom: first,
    workdays: true,
    valueOn: (day) => {
      if (fileEnd && day <= fileEnd) return fileOn(day);
      if (checkFrom && day >= checkFrom) {
        const d = checkDays.get(day);
        return d ? outcomes(d) : [0, 0, 0];
      }
      return null;
    },
    soFar: null,
  });
}

function filed(input: SeasonalRecordsInput, short: string | null): SeriesWire | null {
  const { filedFrom, today, asOf } = input;
  if (!filedFrom) return null;
  const leftOut: LeftOut[] = short ? [{ code: "H-300", from: short }] : [];
  const byDay = new Map(programDays(input.filed, input.program, ["application"], leftOut));
  // A day's filings are whole once it's over and our check has read past it.
  const last = addDays(minDay(asOf !== null ? easternDay(asOf) : today, today), -1);
  if (last < filedFrom) return null;
  return packSeries({
    key: "filed",
    width: 1,
    first: filedFrom,
    last,
    dayFrom: filedFrom,
    workdays: false,
    // From the month our check runs short, a count leaving H-2A applications out isn't held.
    valueOn: (day) => (short && day.slice(0, 7) >= short ? null : [byDay.get(day) ?? 0]),
    soFar: null,
  });
}
