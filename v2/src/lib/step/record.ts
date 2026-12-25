/**
 * A step page's record (U1, Dec 2026): what was counted each day, carried to the browser small enough that every
 * period pick and comparison is added up there, with no request.
 *
 * OWNS: packing a record (each day's values from the day it's held by day, whole months before that), reading it
 * back, what any day is (counted, a day DOL didn't work, a day nobody counted, not published yet, today so far, before
 * the record), and adding up a span. A day nobody counted is never a zero, and a day DOL didn't work is never drawn
 * as one. Which record holds a day (DOL's file or our check) is the caller's rule: for PERM decisions,
 * src/lib/decisionPeriods.ts `decidedOn`.
 *
 * WHY MONTHS BEFORE THE DAYS. The page carries the recent years day by day and the older record as whole months:
 * every month, quarter and year back to the record's first day adds up exactly, the page stays light, and the daily
 * record isn't handed out whole in one block of the page. A day, a week or a range older than the days asks for a
 * month instead (the caller says so in words).
 *
 * Plain module, so the unit project tests it and the client picker imports it.
 */

import { worksOn, type WorkdayRule } from "@/lib/decisionPeriods";
import { dayFromNumber, dayNumber } from "@/lib/time";
import { monthFromIndex, monthIndex } from "@convex/lib/months";

/** Today so far, read at `asOf`, and earlier days counted to the same time of day, for a fair comparison. */
export interface SoFarWire {
  day: string;
  /** When the reading was taken, epoch ms. */
  asOf: number;
  values: number[];
  sameHour: { day: string; values: number[] }[];
}

export interface SeriesWire {
  key: string;
  /** How many values each day holds: the scheme's measures, in its order. */
  width: number;
  /** The record's first day, and its last whole day (null with none yet). */
  first: string;
  last: string | null;
  /** The first day held day by day, the first of a month; whole months before it. */
  dayFrom: string;
  /** dayFrom to last, one entry a day: the values in base 36 joined by ".", "0" for all zero, "" for a day not held. */
  days: string;
  /** first's month to the month before dayFrom, one entry a month, the same way. */
  months: string;
  /** How its days count (WorkdayRule): by DOL's working days, a weekend, a holiday or a shutdown day is one it didn't work. */
  workdays: WorkdayRule;
  soFar: SoFarWire | null;
}

export interface SeriesInput extends Omit<SeriesWire, "days" | "months"> {
  /** A day's values, or null when no record holds it. */
  valueOn: (day: string) => readonly number[] | null;
  /**
   * A whole month's values before dayFrom, for a record that holds its older years by month only (DOL's published
   * files of wage determinations); null for a month it doesn't hold. Left out, a month is its days added up.
   */
  monthOn?: (ym: string) => readonly number[] | null;
}

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const monthOf = (day: string) => day.slice(0, 7);
const lastOfMonth = (ym: string) => addDays(`${monthFromIndex(monthIndex(ym) + 1)}-01`, -1);

function packOne(values: readonly number[] | null): string {
  if (!values) return "";
  if (values.every((v) => v === 0)) return "0";
  return values.map((v) => Math.max(0, Math.round(v)).toString(36)).join(".");
}

function unpackOne(entry: string, width: number): number[] | null {
  if (entry === "") return null;
  if (entry === "0") return new Array<number>(width).fill(0);
  const values = entry.split(".").map((x) => parseInt(x, 36));
  return values.length === width && values.every(Number.isFinite) ? values : null;
}

/** A record packed for the page. */
export function packSeries(input: SeriesInput): SeriesWire {
  const { valueOn, monthOn, ...rest } = input;
  const days: string[] = [];
  if (input.last) for (let d = input.dayFrom; d <= input.last; d = addDays(d, 1)) days.push(packOne(valueOn(d)));
  const months: string[] = [];
  for (let m = monthOf(input.first); m < monthOf(input.dayFrom); m = monthFromIndex(monthIndex(m) + 1)) {
    if (monthOn) {
      months.push(packOne(monthOn(m)));
      continue;
    }
    const sum = new Array<number>(input.width).fill(0);
    let held = true;
    const from = m === monthOf(input.first) ? input.first : `${m}-01`;
    for (let d = from; d <= lastOfMonth(m); d = addDays(d, 1)) {
      const v = valueOn(d);
      if (!v) {
        held = false;
        break;
      }
      v.forEach((x, i) => (sum[i]! += x));
    }
    months.push(held ? packOne(sum) : "");
  }
  return { ...rest, days: days.join(","), months: months.join(",") };
}

export interface StepSeries {
  key: string;
  width: number;
  first: string;
  last: string | null;
  dayFrom: string;
  workdays: WorkdayRule;
  soFar: SoFarWire | null;
  /** A day's values from dayFrom to last, or null where none is held. */
  day: (day: string) => number[] | null;
  /** A whole month's values before dayFrom ("YYYY-MM"), or null where it isn't held whole. */
  month: (ym: string) => number[] | null;
}

/** A packed record, ready to add up. */
export function readSeries(w: SeriesWire): StepSeries {
  const days = w.days === "" ? [] : w.days.split(",");
  const months = w.months === "" ? [] : w.months.split(",");
  const dayZero = dayNumber(w.dayFrom);
  const monthZero = monthIndex(monthOf(w.first));
  return {
    key: w.key,
    width: w.width,
    first: w.first,
    last: w.last,
    dayFrom: w.dayFrom,
    workdays: w.workdays,
    soFar: w.soFar,
    day: (day) => {
      const i = dayNumber(day) - dayZero;
      const entry = Number.isInteger(i) && i >= 0 ? days[i] : undefined;
      return entry === undefined ? null : unpackOne(entry, w.width);
    },
    month: (ym) => {
      const i = monthIndex(ym) - monthZero;
      const entry = Number.isInteger(i) && i >= 0 ? months[i] : undefined;
      return entry === undefined ? null : unpackOne(entry, w.width);
    },
  };
}

/**
 * What a day is in a record, on `today` (the Eastern day):
 *   counted        a day the record holds
 *   off            a day DOL didn't work (a record of its decisions only); held values still count in a total
 *   missing        a day inside the record that no record holds: never a zero
 *   by-month       older than the days, held only inside its whole month
 *   before         before the record's first day
 *   not-published  after the last whole day and before today: not counted yet
 *   so-far         today, with a reading; not-read: today, before its first reading
 *   future         after today
 */
export type DayState = "counted" | "off" | "missing" | "by-month" | "before" | "not-published" | "so-far" | "not-read" | "future";

export function dayState(s: StepSeries, day: string, today: string): DayState {
  if (day > today) return "future";
  if (day === today && (s.last === null || day > s.last)) return s.soFar?.day === day ? "so-far" : "not-read";
  if (day < s.first) return "before";
  if (s.last === null || day > s.last) return "not-published";
  if (day < s.dayFrom) return "by-month";
  if (s.workdays && !worksOn(day, s.workdays)) return "off";
  return s.day(day) ? "counted" : "missing";
}

/** A span added up: the values, the working days among the days counted, the days counted, the working days missing. */
export interface Tally {
  start: string;
  end: string;
  values: number[];
  /** DOL's working days counted (every day counted, for a record of calendar days). */
  workdays: number;
  days: number;
  /** Working days inside the span no record holds. */
  missing: number;
}

/**
 * The span from `start` to `end`, both inside the record (first to last). Before the days start the record holds
 * whole months only: a span cutting one refuses with "by-month".
 */
export function tallySpan(s: StepSeries, start: string, end: string): Tally | { refused: "by-month" } {
  const t: Tally = { start, end, values: new Array<number>(s.width).fill(0), workdays: 0, days: 0, missing: 0 };
  const counts = (d: string) => (s.workdays ? worksOn(d, s.workdays) : true);
  let d = start;
  if (d < s.dayFrom) {
    const monthsEnd = end < s.dayFrom ? end : addDays(s.dayFrom, -1);
    if (d !== `${monthOf(d)}-01` && d !== s.first) return { refused: "by-month" };
    if (monthsEnd !== lastOfMonth(monthOf(monthsEnd))) return { refused: "by-month" };
    for (let m = monthOf(d); m <= monthOf(monthsEnd); m = monthFromIndex(monthIndex(m) + 1)) {
      const v = s.month(m);
      const from = m === monthOf(s.first) ? s.first : `${m}-01`;
      for (let x = from; x <= lastOfMonth(m); x = addDays(x, 1)) {
        if (!counts(x)) continue;
        if (v) t.workdays += 1;
        else t.missing += 1;
      }
      if (v) {
        v.forEach((x, i) => (t.values[i]! += x));
        t.days += dayNumber(lastOfMonth(m)) - dayNumber(from) + 1;
      }
    }
    d = addDays(monthsEnd, 1);
  }
  for (; d <= end; d = addDays(d, 1)) {
    const v = s.day(d);
    if (v) {
      v.forEach((x, i) => (t.values[i]! += x));
      t.days += 1;
      if (counts(d)) t.workdays += 1;
    } else if (counts(d)) {
      t.missing += 1;
    }
  }
  return t;
}
