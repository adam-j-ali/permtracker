/** The parts every date calculation shares: what it's sent, what it gives back and how a caller's mistake is said. */
import { isValidISODate } from "@convex/lib/perm/dates";


import type { BulletinMonth } from "@convex/lib/perm";
import { longDayOf } from "@convex/lib/months";

/** What a calculation may be sent, by name. Dates are YYYY-MM-DD. */
export type DateAsk = (name: string) => string;

export interface DatedDay {
  label: string;
  date: string;
  detail: string | null;
}

/** One part of an answer, as a page shows it: a heading, the line that says it, then why. */
export interface Finding {
  part: string;
  tone: string;
  headline: string;
  detail: readonly string[];
  rules: readonly string[];
}

export interface Worked {
  dates: DatedDay[];
  summary: string | null;
  warnings: string[];
  /** The visa bulletin the answer read, for a calculation that reads them. */
  bulletin?: { usedMonth: string | null; readThrough: string | null };
  /** The rules of this answer, when the rule it applies names them itself. */
  rules?: string[];
  /** The answer part by part, and what to do next, for a calculation whose page shows them so. */
  findings?: Finding[];
  steps?: { text: string; url: string | null }[];
}

/** Every visa bulletin held, both sets, oldest first: what the CSPA age is read from. */
export interface Bulletins {
  employment: readonly BulletinMonth[];
  family: readonly BulletinMonth[];
}

export interface Calculation {
  /** The page that calculates it. */
  path: string;
  rules: readonly string[];
  source: string;
  /** The names this calculation reads; anything else packed into `values` is refused. */
  takes: readonly string[];
  work: (ask: Asked, today: string, bulletins: Bulletins | null) => Worked;
}

/** What a caller's words couldn't give the calculation, said back to them. */
export class Unreadable extends Error {}

/** The days answered about: from this one to this many years after today. */
export const EARLIEST_DAY = "1950-01-01";
export const YEARS_AHEAD = 10;

/** The caller's values, checked as each calculation asks for them. */
export interface Asked {
  text: DateAsk;
  day: (name: string, what: string) => string;
  maybeDay: (name: string, what: string) => string | undefined;
  /** As day and maybeDay, refusing a day before 1950 or more than 10 years ahead. */
  near: (name: string, what: string) => string;
  maybeNear: (name: string, what: string) => string | undefined;
  /** One of the listed values; `fallback` when the caller sends none, else it must be sent. */
  one: <T extends string>(name: string, what: string, values: readonly T[], fallback?: T) => T;
}

export function withinReach(name: string, what: string, day: string, today: string): string {
  const latest = `${Number(today.slice(0, 4)) + YEARS_AHEAD}${today.slice(4)}`;
  if (day < EARLIEST_DAY || day > latest) throw new Unreadable(`Send ${name}, ${what}, between ${longDayOf(EARLIEST_DAY)} and ${longDayOf(latest)}.`);
  return day;
}

export const asked = (get: DateAsk, today: string): Asked => {
  const text: DateAsk = (name) => get(name).trim();
  const maybeDay = (name: string, what: string) => {
    const value = text(name);
    if (!value) return undefined;
    if (!isValidISODate(value)) throw new Unreadable(`${name}, ${what}, must be a real day as YYYY-MM-DD.`);
    return value;
  };
  const day = (name: string, what: string) => {
    const value = maybeDay(name, what);
    if (!value) throw new Unreadable(`Send ${name}, ${what}, as YYYY-MM-DD.`);
    return value;
  };
  return {
    text,
    maybeDay,
    day,
    near: (name, what) => withinReach(name, what, day(name, what), today),
    maybeNear: (name, what) => {
      const value = maybeDay(name, what);
      return value === undefined ? undefined : withinReach(name, what, value, today);
    },
    one: (name, what, values, fallback) => {
      const value = text(name) || fallback || "";
      const hit = values.find((v) => v === value);
      if (!hit) throw new Unreadable(`Send ${name}, ${what}: ${values.join(", ")}.`);
      return hit;
    },
  };
};

export const on = (label: string, date: string, detail: string | null = null): DatedDay => ({ label, date, detail });
