/**
 * Which past days answer for a landing date at an airport: the same weekday in the same three weeks of each past year,
 * or, near a holiday, the same day of that holiday's stretch. A holiday moves through the calendar and its crowds move
 * with it, so the date alone would set Thanksgiving against an ordinary week. And what those days say for one hour.
 */
import { getFederalHolidays } from "@convex/lib/perm/dates/holidays";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

import { averageMinutes } from "@/lib/airportWaits";

/** Days each side of the same month and day: three weeks, so a weekday falls three times in each year. */
export const WINDOW_DAYS = 10;
/** From this many days on, "usually up to" leaves out the worst fifth; with fewer, the longest day is said. */
export const DAYS_FOR_USUAL = 5;
const USUAL_SHARE = 0.8;

/** Sunday is 0, as CBP's days are stored. 1970-01-01 was a Thursday. */
export const weekdayOf = (day: string): number => (((dayNumber(day) + 4) % 7) + 7) % 7;

const pad = (n: number): string => String(n).padStart(2, "0");

/** Western Easter Sunday (the Gregorian computus). */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  return `${year}-${pad(Math.floor((h + l - 7 * m + 114) / 31))}-${pad(((h + l - 7 * m + 114) % 31) + 1)}`;
}

const thanksgiving = (year: number): string => getFederalHolidays(year).find((h) => h.name === "Thanksgiving")!.date;

interface Holiday {
  name: string;
  /** How many days before and after the day itself its travel runs. */
  before: number;
  after: number;
  day: (year: number) => string;
}

const HOLIDAYS: readonly Holiday[] = [
  { name: "Thanksgiving", before: 5, after: 4, day: thanksgiving },
  // The Saturday a week before Easter Sunday to the Monday after it: the spring break most schools take.
  { name: "Easter and spring break", before: 8, after: 1, day: easterSunday },
  { name: "the Fourth of July", before: 4, after: 4, day: (y) => `${y}-07-04` },
  { name: "Christmas and New Year", before: 6, after: 10, day: (y) => `${y}-12-25` },
];

interface Near {
  holiday: Holiday;
  year: number;
  /** Days from the holiday, negative before it. */
  offset: number;
}

/** The holiday stretch a date falls in, with the year that holiday is in (January 2 belongs to the year before). */
function near(date: string): Near | null {
  const year = Number(date.slice(0, 4));
  for (const holiday of HOLIDAYS) {
    for (const y of [year - 1, year, year + 1]) {
      const offset = dayNumber(date) - dayNumber(holiday.day(y));
      if (offset >= -holiday.before && offset <= holiday.after) return { holiday, year: y, offset };
    }
  }
  return null;
}

export interface PastDays {
  /** The holiday the days were matched by, or null for the three weeks around the date. */
  holiday: string | null;
  days: string[];
}

/** The past days that answer for `date`, oldest first, among the days from `first` to `last`. */
export function pastDays(date: string, first: string, last: string): PastDays {
  const found = near(date);
  const weekday = weekdayOf(date);
  const from = Number(first.slice(0, 4)) - 1;
  const days: number[] = [];
  if (found) {
    for (let y = from; y < found.year; y++) {
      const target = dayNumber(found.holiday.day(y)) + found.offset;
      // The landing's weekday nearest that day of the stretch; a holiday that moves with the week needs no step.
      days.push(target + ((((weekday - weekdayOf(dayFromNumber(target)) + 10) % 7) + 7) % 7) - 3);
    }
  } else {
    for (let y = from; y < Number(date.slice(0, 4)); y++) {
      // February 29 counts as March 1 in a year without it.
      const middle = Date.UTC(y, Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10))) / 86_400_000;
      for (let n = middle - WINDOW_DAYS; n <= middle + WINDOW_DAYS; n++) if (weekdayOf(dayFromNumber(n)) === weekday) days.push(n);
    }
  }
  return {
    holiday: found?.holiday.name ?? null,
    days: days.map(dayFromNumber).filter((d) => d >= first && d <= last && d < date),
  };
}

/** One day's arrival hours as stored: hour, non-US passengers and their minutes summed, then the same for US citizens. */
export type DayHours = readonly number[];
const STRIDE = 5;
export type Passport = "non" | "us";

export interface HourAnswer {
  /** Days with passengers of this kind landing that hour. */
  days: number;
  /** Their average wait, weighted by passengers. */
  average: number;
  /** The wait four in five of those days stayed within, or the longest day's when there are too few to say. */
  upTo: number;
  passengers: number;
}

/** What `days` say for one arrival hour, or null when nobody of that kind landed then. */
export function hourAnswer(held: ReadonlyMap<string, DayHours>, days: readonly string[], hour: number, who: Passport): HourAnswer | null {
  const at = who === "non" ? 1 : 3;
  const each: number[] = [];
  let passengers = 0;
  let sum = 0;
  for (const day of days) {
    const hours = held.get(day);
    if (!hours) continue;
    for (let i = 0; i < hours.length; i += STRIDE) {
      if (hours[i] !== hour || !hours[i + at]) continue;
      passengers += hours[i + at]!;
      sum += hours[i + at + 1]!;
      each.push(hours[i + at + 1]! / hours[i + at]!);
    }
  }
  const average = averageMinutes(sum, passengers);
  if (average === null) return null;
  each.sort((a, b) => a - b);
  const upTo = each.length >= DAYS_FOR_USUAL ? each[Math.ceil(USUAL_SHARE * each.length) - 1]! : each.at(-1)!;
  return { days: each.length, average, upTo: Math.round(upTo), passengers };
}
