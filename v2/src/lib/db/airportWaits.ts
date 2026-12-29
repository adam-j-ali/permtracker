import "server-only";

import { cache } from "react";

import { HOUR_MONTHS, RECENT_DAYS, type DayTotal, type HourSum, type MonthOfDays, type Sums } from "@/lib/airportWaits";
import { shiftMonth } from "@convex/lib/months";

import { rows } from "./client";

/**
 * CBP's airport passport-control waits as `scripts/ingest_airport_waits.py` stored them. Before the first load the
 * tables aren't there and every read answers null; any other failed read throws, so a page keeps its last good render.
 */

const SUMS = `SUM(flights) flights, SUM(passengers) passengers, SUM(measured) measured, SUM(wait_sum) waitSum,
  MAX(max_wait) maxWait, SUM(us_pax) usPax, SUM(us_sum) usSum, MAX(us_max) usMax, SUM(non_pax) nonPax,
  SUM(non_sum) nonSum, MAX(non_max) nonMax`;
const BANDS = Array.from({ length: 7 }, (_, i) => `SUM(band_${i}) band_${i}`).join(", ");

type Row = Record<string, unknown>;

const numbers = <T extends string>(r: Row, keys: readonly T[]): Record<T, number> =>
  Object.fromEntries(keys.map((k) => [k, Number(r[k] ?? 0)])) as Record<T, number>;

const SUM_KEYS = ["flights", "passengers", "measured", "waitSum", "maxWait", "usPax", "usSum", "usMax", "nonPax", "nonSum", "nonMax"] as const;

const sumsOf = (r: Row): Sums => numbers(r, SUM_KEYS);
const bandsOf = (r: Row): number[] => Array.from({ length: 7 }, (_, i) => Number(r[`band_${i}`] ?? 0));

const orNull = async <T>(read: () => Promise<T>): Promise<T | null> => {
  try {
    return await read();
  } catch (e) {
    if (/no such table/i.test(String(e))) return null;
    throw e;
  }
};

const shift = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The first day of the newest RECENT_DAYS days, and of the months the hour figures cover. */
export interface Window {
  /** The first day held of any airport. */
  first: string;
  from: string;
  to: string;
  hourMonth: string;
}

export const getAirportWindow = cache(async (): Promise<Window | null> =>
  orNull(async () => {
    // One aggregate to a subquery, so each is read from the end of the day index.
    const [r] = await rows<{ first: string | null; day: string | null }>(
      "SELECT (SELECT MIN(day) FROM airport_wait_days) first, (SELECT MAX(day) FROM airport_wait_days) day",
    );
    if (!r?.day) return null;
    const to = String(r.day);
    const [y, m] = to.split("-").map(Number) as [number, number];
    const month = new Date(Date.UTC(y, m - HOUR_MONTHS, 1)).toISOString().slice(0, 7);
    return { first: String(r.first), from: shift(to, 1 - RECENT_DAYS), to, hourMonth: month };
  }),
);

export interface AirportRecent {
  airport: string;
  sums: Sums;
}

/** Every airport's newest RECENT_DAYS days. */
export const getAirportsRecent = cache(async (from: string): Promise<AirportRecent[]> => {
  const found = await rows<Row>(`SELECT airport, ${SUMS} FROM airport_wait_days WHERE day >= ? GROUP BY airport`, [from]);
  return found.map((r) => ({ airport: String(r.airport), sums: sumsOf(r) }));
});

export interface TerminalRecent {
  terminal: string;
  name: string;
  sums: Sums;
}

export interface AirportDetail {
  recent: Sums | null;
  /** The RECENT_DAYS days before those. */
  before: Sums | null;
  bands: number[];
  terminals: TerminalRecent[];
  /** Every month held, oldest first. */
  months: Array<{ month: string; sums: Sums }>;
  /** Weekday and hour sums over the hour months. */
  hours: HourSum[];
  /** The longest non-US wait of the newest RECENT_DAYS days. */
  longest: { day: string; terminal: string; minutes: number } | null;
}

export const getAirportDetail = cache(async (airport: string, window: Window): Promise<AirportDetail> => {
  const [terminals, named, earlier, months, hours, longest] = await Promise.all([
    rows<Row>(
      `SELECT terminal, ${SUMS}, ${BANDS} FROM airport_wait_days WHERE airport = ? AND day >= ? GROUP BY terminal`,
      [airport, window.from],
    ),
    // Oldest first, so the last name read for a terminal is the one CBP gives it now.
    rows<Row>(
      `SELECT terminal, terminal_name FROM airport_wait_days WHERE airport = ? AND day >= ? ORDER BY day`,
      [airport, window.from],
    ),
    rows<Row>(
      `SELECT ${SUMS} FROM airport_wait_days WHERE airport = ? AND day >= ? AND day < ?`,
      [airport, shift(window.from, -RECENT_DAYS), window.from],
    ),
    rows<Row>(
      `SELECT substr(day, 1, 7) month, ${SUMS} FROM airport_wait_days WHERE airport = ? GROUP BY 1 ORDER BY 1`,
      [airport],
    ),
    rows<Row>(
      `SELECT weekday, hour, SUM(non_pax) nonPax, SUM(non_sum) nonSum, SUM(us_pax) usPax, SUM(us_sum) usSum
         FROM airport_wait_hours WHERE airport = ? AND month >= ? GROUP BY weekday, hour`,
      [airport, window.hourMonth],
    ),
    rows<Row>(
      `SELECT day, terminal_name, non_max FROM airport_wait_days
        WHERE airport = ? AND day >= ? AND non_pax > 0 ORDER BY non_max DESC, day DESC LIMIT 1`,
      [airport, window.from],
    ),
  ]);
  const names = new Map(named.map((r) => [String(r.terminal), String(r.terminal_name)]));
  const parts = terminals.map((r) => ({ terminal: String(r.terminal), name: names.get(String(r.terminal)) ?? String(r.terminal), sums: sumsOf(r), bands: bandsOf(r) }));
  const total = parts.length
    ? parts.reduce<Sums>(
        (a, p) => Object.fromEntries(SUM_KEYS.map((k) => [k, k.endsWith("Max") || k === "maxWait" ? Math.max(a[k], p.sums[k]) : a[k] + p.sums[k]])) as unknown as Sums,
        numbers({}, SUM_KEYS),
      )
    : null;
  return {
    recent: total,
    before: earlier[0] ? sumsOf(earlier[0]) : null,
    bands: Array.from({ length: 7 }, (_, i) => parts.reduce((a, p) => a + p.bands[i]!, 0)),
    terminals: parts.map(({ terminal, name, sums }) => ({ terminal, name, sums })),
    months: months.map((r) => ({ month: String(r.month), sums: sumsOf(r) })),
    hours: hours.map((r) => ({ ...numbers(r, ["weekday", "hour", "nonPax", "nonSum", "usPax", "usSum"] as const) })),
    longest: longest[0]
      ? { day: String(longest[0].day), terminal: String(longest[0].terminal_name), minutes: Number(longest[0].non_max) }
      : null,
  };
});

/** Every held day of one weekday at an airport with its arrival hours, as src/lib/airportDates.ts reads them; null before the first load. */
export const getAirportDays = cache(async (airport: string, weekday: number): Promise<Record<string, number[]> | null> =>
  orNull(async () => {
    const found = await rows<{ day: string; hours: string }>(
      "SELECT day, hours FROM airport_wait_day_hours WHERE airport = ? AND weekday = ? ORDER BY day",
      [airport, weekday],
    );
    return Object.fromEntries(found.map((r) => [String(r.day), JSON.parse(String(r.hours)) as number[]]));
  }),
);

/** Every held day of one airport, its terminals added up: the busiest days and the weeks of each year. */
export const getAirportDayTotals = cache(async (airport: string): Promise<DayTotal[]> => {
  const found = await rows<Row>(
    "SELECT day, SUM(passengers) passengers, SUM(non_pax) nonPax, SUM(non_sum) nonSum FROM airport_wait_days WHERE airport = ? GROUP BY day",
    [airport],
  );
  return found.map((r) => ({ day: String(r.day), ...numbers(r, ["passengers", "nonPax", "nonSum"] as const) }));
});

/** Every airport's two compared months (`comparedMonths`). */
export const getAirportMonths = cache(async (month: string, yearBefore: string): Promise<MonthOfDays[]> => {
  const found = await rows<Row>(
    `SELECT airport, substr(day, 1, 7) month, COUNT(DISTINCT day) days, SUM(non_pax) nonPax, SUM(non_sum) nonSum
       FROM airport_wait_days WHERE (day >= ? AND day < ?) OR (day >= ? AND day < ?) GROUP BY airport, month`,
    [month, shiftMonth(month, 1), yearBefore, shiftMonth(yearBefore, 1)],
  );
  return found.map((r) => ({ airport: String(r.airport), month: String(r.month), ...numbers(r, ["days", "nonPax", "nonSum"] as const) }));
});
