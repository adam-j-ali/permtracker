/**
 * CBP's passport-control waits for arriving flights, as the pages, the search and the API say them. A wait is CBP's
 * "flight processing time": how long arriving passengers took to clear passport control, not bags or the rest of the
 * airport. Every average is weighted by passengers: the stored sums are each hour's average times its passengers,
 * filled by scripts/ingest_airport_waits.py. Nothing here forecasts a wait.
 */
import registry from "../../scripts/data/airports.json";
import { MONTH_ABBR, shiftMonth } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";
import { hourWords, waitWords } from "@/lib/clockWords";

export const AIRPORT_WAITS_PATH = "/airport-wait-times";

export interface Airport {
  /** The IATA code, as CBP and tickets write it. */
  code: string;
  slug: string;
  name: string;
  city: string;
  state: string;
  /** Other ways people type it. */
  words: string;
}

export const AIRPORTS: readonly Airport[] = registry.airports.map((a) => ({ ...a, slug: a.code.toLowerCase() }));

const BY_SLUG = new Map(AIRPORTS.map((a) => [a.slug, a]));
export const airportBySlug = (slug: string): Airport | undefined => BY_SLUG.get(slug);
/** "Orlando (MCO)"; a name that ends in its code or in brackets keeps one pair ("New York JFK", "Guam, GUM"). */
export const airportNamed = (a: Airport): string =>
  a.name.endsWith(a.code) ? a.name : a.name.endsWith(")") ? `${a.name}, ${a.code}` : `${a.name} (${a.code})`;
/** Where it is, naming each place once: "Chicago O'Hare, Illinois", "New York JFK". */
export const airportPlace = (a: Airport): string => [a.name, ...[a.city, a.state].filter((p) => !a.name.includes(p))].join(", ");
/** The other airports of the same metro area (`metros` in the registry). */
export const nearbyAirports = (code: string): Airport[] =>
  registry.metros
    .find((metro) => metro.includes(code))
    ?.filter((other) => other !== code)
    .flatMap((other) => AIRPORTS.find((a) => a.code === other) ?? []) ?? [];

/** CBP's two passenger figures are by citizenship alone. */
export const NO_GLOBAL_ENTRY_LINE = "CBP's figures don't show the Global Entry line on its own: they're split into US citizens and everyone else.";

export const airportHref = (code: string): string => `${AIRPORT_WAITS_PATH}/${code.toLowerCase()}`;

/** The days the headline figures cover, and the months the hour and weekday figures do. */
export const RECENT_DAYS = 28;
export const HOUR_MONTHS = 3;
/** Fewer non-US passengers than this and an average says more about a few flights than about the airport. */
export const MIN_PASSENGERS = 500;
/** The same, for one arrival hour across the hour months. */
export const MIN_HOUR_PASSENGERS = 300;
/** And for one hour of one weekday, which holds about a seventh of the passengers. */
export const MIN_WEEKDAY_HOUR_PASSENGERS = Math.round(MIN_HOUR_PASSENGERS / 7);

export interface Sums {
  flights: number;
  passengers: number;
  /** Passengers CBP's overall average covers (it leaves some out). */
  measured: number;
  waitSum: number;
  maxWait: number;
  usPax: number;
  usSum: number;
  usMax: number;
  nonPax: number;
  nonSum: number;
  nonMax: number;
}

/** A weighted average in whole minutes, or null when nobody is behind it (never a zero). */
export const averageMinutes = (sum: number, passengers: number): number | null => (passengers > 0 ? Math.round(sum / passengers) : null);

/** A group's average when enough passengers are behind it. */
export const enoughAverage = (sum: number, passengers: number, least = MIN_PASSENGERS): number | null =>
  passengers >= least ? averageMinutes(sum, passengers) : null;

/** CBP's bands, as the upper end of each in minutes. */
const BAND_ENDS = [15, 30, 45, 60, 90, 120, null] as const;

/** "half waited 15 minutes or less", from CBP's counts of passengers in each band; null without any. */
export function halfWaitedWords(bands: readonly number[]): string | null {
  const total = bands.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  let seen = 0;
  const at = bands.findIndex((n) => (seen += n) * 2 >= total);
  const end = BAND_ENDS[at];
  return end == null ? "half waited more than 2 hours" : `half waited ${end} minutes or less`;
}

export interface HourSum extends Pick<Sums, "nonPax" | "nonSum" | "usPax" | "usSum"> {
  weekday: number;
  hour: number;
}

export interface UsualHour {
  hour: number;
  non: number | null;
  us: number | null;
}

/** Each arrival hour's usual wait over the weekdays asked (all of them by default). */
export function usualByHour(sums: readonly HourSum[], weekday?: number): UsualHour[] {
  const hours = Array.from({ length: 24 }, () => ({ nonPax: 0, nonSum: 0, usPax: 0, usSum: 0 }));
  for (const s of sums) {
    if (weekday !== undefined && s.weekday !== weekday) continue;
    const h = hours[s.hour]!;
    h.nonPax += s.nonPax;
    h.nonSum += s.nonSum;
    h.usPax += s.usPax;
    h.usSum += s.usSum;
  }
  const least = weekday === undefined ? MIN_HOUR_PASSENGERS : MIN_WEEKDAY_HOUR_PASSENGERS;
  return hours.map((h, hour) => ({ hour, non: enoughAverage(h.nonSum, h.nonPax, least), us: enoughAverage(h.usSum, h.usPax, least) }));
}

/** The arrival hours with the shortest and the longest usual non-US wait, or null without two that differ. */
export function bestAndWorst(hours: readonly UsualHour[]): { best: UsualHour & { non: number }; worst: UsualHour & { non: number } } | null {
  const known = hours.filter((h): h is UsualHour & { non: number } => h.non !== null);
  if (known.length < 2) return null;
  const best = known.reduce((a, b) => (b.non < a.non ? b : a));
  const worst = known.reduce((a, b) => (b.non > a.non ? b : a));
  return best.non === worst.non ? null : { best, worst };
}

export const dayWords = (day: string): string => `${MONTH_ABBR[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

/** One held day at an airport, its terminals added up. */
export interface DayTotal {
  day: string;
  passengers: number;
  nonPax: number;
  nonSum: number;
}

export const BUSIEST_DAYS = 10;

/** The days the most passengers arrived, the newer first where two tie. */
export const busiestDays = (days: readonly DayTotal[]): DayTotal[] =>
  [...days].sort((a, b) => b.passengers - a.passengers || b.day.localeCompare(a.day)).slice(0, BUSIEST_DAYS);

export const WEEKS = 52;
/** Seven-day stretches counted from January 1; the year's last day or two join the 52nd. */
export const weekOfYear = (day: string): number => Math.min(WEEKS - 1, Math.floor((dayNumber(day) - dayNumber(`${day.slice(0, 4)}-01-01`)) / 7));
/** "Jan 1", "Jan 8": the day a week of the year starts, in a year without February 29. */
export const weekWords = (week: number): string => dayWords(dayFromNumber(dayNumber("2027-01-01") + week * 7));

/** Each week of the year's usual non-US wait over the days given, null without enough passengers. */
export function waitByWeek(days: readonly DayTotal[]): (number | null)[] {
  const weeks = Array.from({ length: WEEKS }, () => ({ nonPax: 0, nonSum: 0 }));
  for (const d of days) {
    const w = weeks[weekOfYear(d.day)]!;
    w.nonPax += d.nonPax;
    w.nonSum += d.nonSum;
  }
  return weeks.map((w) => enoughAverage(w.nonSum, w.nonPax));
}

/** The weeks of the year with the shortest and the longest usual wait, or null without two that differ. */
export function bestAndWorstWeek(weeks: readonly (number | null)[]): { best: { week: number; non: number }; worst: { week: number; non: number } } | null {
  const known = weeks.flatMap((non, week) => (non === null ? [] : [{ week, non }]));
  if (known.length < 2) return null;
  const best = known.reduce((a, b) => (b.non < a.non ? b : a));
  const worst = known.reduce((a, b) => (b.non > a.non ? b : a));
  return best.non === worst.non ? null : { best, worst };
}

/** The newest month held to its last day, and the same month a year before. */
export function comparedMonths(newestDay: string): { month: string; yearBefore: string } {
  const complete = dayFromNumber(dayNumber(newestDay) + 1).endsWith("-01");
  const month = complete ? newestDay.slice(0, 7) : shiftMonth(newestDay.slice(0, 7), -1);
  return { month, yearBefore: shiftMonth(month, -12) };
}

/** Fewer days held than this and a month is one that started late, not one to set against another. */
export const MIN_MONTH_DAYS = 20;

export interface MonthOfDays {
  airport: string;
  month: string;
  days: number;
  nonPax: number;
  nonSum: number;
}

export interface YearChange {
  airport: string;
  now: number;
  before: number;
}

/** Each airport with both months whole enough, the most slowed first. */
export function yearOverYear(held: readonly MonthOfDays[], { month, yearBefore }: { month: string; yearBefore: string }): YearChange[] {
  const average = (airport: string, of: string): number | null => {
    const m = held.find((h) => h.airport === airport && h.month === of);
    return m && m.days >= MIN_MONTH_DAYS ? enoughAverage(m.nonSum, m.nonPax) : null;
  };
  return [...new Set(held.map((h) => h.airport))]
    .flatMap((airport) => {
      const now = average(airport, month);
      const before = average(airport, yearBefore);
      return now === null || before === null ? [] : [{ airport, now, before }];
    })
    .sort((a, b) => b.now - b.before - (a.now - a.before) || a.airport.localeCompare(b.airport));
}

/** An airport page's first sentence. */
export function airportAnswer(a: Airport, recent: Sums | null, hours: readonly UsualHour[], from: string, to: string): string {
  const wait = recent ? enoughAverage(recent.nonSum, recent.nonPax) : null;
  if (wait === null) return `Too few international flights reached ${a.code} from ${dayWords(from)} to ${dayWords(to)} to say a wait.`;
  const pick = bestAndWorst(hours);
  const said = `Passport control at ${a.code} took non-US passengers ${waitWords(wait)} on average from ${dayWords(from)} to ${dayWords(to)}.`;
  if (!pick) return said;
  return `${said} Best hour to land: ${hourWords(pick.best.hour)}, worst: ${hourWords(pick.worst.hour)}.`;
}
