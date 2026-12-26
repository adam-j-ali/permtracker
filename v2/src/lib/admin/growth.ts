/**
 * The admin Analytics tab's sums over `Growth.days` (convex/lib/growthShape.ts). Pure.
 *
 * A comparison never sets part of a day against a whole one: the day that's still running, and its counterpart a day,
 * week or month earlier, are both counted up to the same Eastern hour. A period that reaches back before the rows
 * do compares with nothing (null), and a figure nobody read is left out, never counted as zero.
 */
import type { Growth, GrowthDay } from "@convex/lib/growthShape";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { daysBetween } from "@convex/lib/time";
import { EASTERN_TIMEZONE, easternDay } from "@/lib/time";

export type HourlyKey = "accounts" | "cases" | "alerts";

/** The Eastern hour of the day, 0 to 23. */
export function easternHour(ms: number): number {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: EASTERN_TIMEZONE }).format(ms));
}

export const byDay = (days: readonly GrowthDay[]): ReadonlyMap<string, GrowthDay> => new Map(days.map((d) => [d.day, d]));

const upTo = (byHour: readonly number[], hour: number) => byHour.slice(0, hour + 1).reduce((a, b) => a + b, 0);

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDaysToISO(day, -((weekday + 6) % 7));
}

const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;

/** Every day from `from` to `to`, both included. */
export function daysThrough(from: string, to: string): string[] {
  const length = daysBetween(from, to) + 1;
  return Array.from({ length: Math.max(0, length) }, (_, i) => addDaysToISO(from, i));
}

export interface Compared {
  now: number;
  /** The period before, counted to the same point; null when the rows don't reach that far back. */
  before: number | null;
}

/**
 * A period that runs to now against the one before it. `current` are its days, today last; `previous` are the matching
 * days of the period before, and `cut` is the index in `previous` that stands for today (counted to the same hour).
 * A previous day past `cut` isn't counted; when `cut` is past the end, the whole period before is.
 */
function compare(map: ReadonlyMap<string, GrowthDay>, key: HourlyKey, current: string[], previous: string[], cut: number, hour: number): Compared {
  const today = current[current.length - 1]!;
  let now = 0;
  for (const day of current) {
    const row = map.get(day);
    if (row) now += day === today ? upTo(row[key].byHour, hour) : row[key].all;
  }
  let before = 0;
  for (const [i, day] of previous.slice(0, cut + 1).entries()) {
    const row = map.get(day);
    if (!row) return { now, before: null };
    before += i === cut ? upTo(row[key].byHour, hour) : row[key].all;
  }
  return { now, before };
}

export interface HeadlineFigure {
  /** Today's whole number so far. */
  today: number;
  day: Compared;
  week: Compared;
  month: Compared;
}

export function headline(growth: Growth, key: HourlyKey): HeadlineFigure {
  const map = byDay(growth.days);
  const today = easternDay(growth.now);
  const hour = easternHour(growth.now);
  const yesterday = addDaysToISO(today, -1);

  const monday = mondayOf(today);
  const week = daysThrough(monday, today);
  const lastWeek = daysThrough(addDaysToISO(monday, -7), addDaysToISO(monday, -1));

  const thisMonth = daysThrough(firstOfMonth(today), today);
  const lastMonthEnd = addDaysToISO(firstOfMonth(today), -1);
  const lastMonth = daysThrough(firstOfMonth(lastMonthEnd), lastMonthEnd);

  return {
    today: map.get(today)?.[key].all ?? 0,
    day: compare(map, key, [today], [yesterday], 0, hour),
    week: compare(map, key, week, lastWeek, week.length - 1, hour),
    // The 31st has no counterpart in a shorter month: the whole of that month stands against it.
    month: compare(map, key, thisMonth, lastMonth, thisMonth.length > lastMonth.length ? lastMonth.length : thisMonth.length - 1, hour),
  };
}

export type ChartMetric = "accounts" | "cases" | "alerts" | "visitors" | "lookups" | "receipts";
export type Grain = "day" | "week" | "month";
export type Range = 7 | 30 | 90 | 365;

export function metricOf(row: GrowthDay, metric: ChartMetric): number | null {
  switch (metric) {
    case "accounts":
      return row.accounts.all;
    case "cases":
      return row.cases.all;
    case "alerts":
      return row.alerts.all;
    case "visitors":
      return row.visits?.people ?? null;
    case "lookups":
      return row.visits?.lookups ?? null;
    case "receipts":
      return row.visits?.receiptLookups ?? null;
  }
}

export interface Bucket {
  /** The first day of the day, week or month. */
  start: string;
  /** Its rows, oldest first. */
  rows: GrowthDay[];
  /** null when no day of it could be read. */
  value: number | null;
  /** The days of it that couldn't be read. */
  unread: number;
  /** The period this many periods earlier; null when the rows don't reach it or it wasn't read. */
  before: number | null;
  /** Today is in it, so it's still filling. */
  current: boolean;
}

const startOf = (day: string, grain: Grain) => (grain === "day" ? day : grain === "week" ? mondayOf(day) : firstOfMonth(day));

/** How many columns a range is at a grain. */
export function columnsIn(range: Range, grain: Grain): number {
  if (grain === "day") return range;
  return grain === "week" ? Math.ceil(range / 7) : Math.max(1, Math.round(range / 30.4));
}

export function buckets(growth: Growth, metric: ChartMetric, grain: Grain, range: Range): Bucket[] {
  const today = easternDay(growth.now);
  const grouped = new Map<string, GrowthDay[]>();
  for (const row of growth.days) {
    const start = startOf(row.day, grain);
    const list = grouped.get(start);
    if (list) list.push(row);
    else grouped.set(start, [row]);
  }
  const all = [...grouped].map(([start, rows]) => {
    const read = rows.map((r) => metricOf(r, metric)).filter((v): v is number => v !== null);
    return {
      start,
      rows,
      value: read.length === 0 ? null : read.reduce((a, b) => a + b, 0),
      unread: rows.length - read.length,
      current: startOf(today, grain) === start,
    };
  });
  const count = Math.min(columnsIn(range, grain), all.length);
  return all.slice(all.length - count).map((b, i) => ({ ...b, before: all[all.length - count + i - count]?.value ?? null }));
}

/** The days of this week, Monday to Sunday, each with its row and the row a week earlier. */
export function weekDays(growth: Growth): Array<{ day: string; today: boolean; row: GrowthDay | null; last: GrowthDay | null }> {
  const map = byDay(growth.days);
  const today = easternDay(growth.now);
  const monday = mondayOf(today);
  return daysThrough(monday, addDaysToISO(monday, 6)).map((day) => ({
    day,
    today: day === today,
    row: day > today ? null : (map.get(day) ?? null),
    last: map.get(addDaysToISO(day, -7)) ?? null,
  }));
}

/** The `length` days ending `ago` days before today, or null when the rows don't hold them all. */
export function daysEnding(growth: Growth, length: number, ago: number): GrowthDay[] | null {
  const map = byDay(growth.days);
  const end = addDaysToISO(easternDay(growth.now), -ago);
  const rows = daysThrough(addDaysToISO(end, 1 - length), end).map((d) => map.get(d));
  return rows.every((r): r is GrowthDay => r !== undefined) ? (rows as GrowthDay[]) : null;
}

/** A sum over days; null when there are none or any of them couldn't be read, since a short sum reads as a fall. */
export function sumOf(rows: readonly GrowthDay[] | null, of: (row: GrowthDay) => number | null): number | null {
  if (!rows) return null;
  let total = 0;
  for (const row of rows) {
    const value = of(row);
    if (value === null) return null;
    total += value;
  }
  return total;
}

export const FUNNEL: ReadonlyArray<{ key: string; label: string; of: (row: GrowthDay) => number | null }> = [
  { key: "people", label: "Visitors, counted by day", of: (r) => r.visits?.people ?? null },
  { key: "lookups", label: "Lookups, case and receipt", of: (r) => (r.visits ? r.visits.lookups + r.visits.receiptLookups : null) },
  { key: "asked", label: "Alerts asked for", of: (r) => r.alerts.asked },
  { key: "confirmed", label: "Alerts confirmed", of: (r) => r.alerts.all },
  { key: "accounts", label: "Accounts made", of: (r) => r.accounts.all },
  { key: "cases", label: "Cases added", of: (r) => r.cases.all },
];

/** The newest reading of who's active, and the one `ago` days before it. */
export function peopleChange(growth: Growth, ago: number): { now: GrowthDay["people"]; before: GrowthDay["people"] } {
  const newest = [...growth.days].reverse().find((d) => d.people !== null);
  if (!newest) return { now: null, before: null };
  return { now: newest.people, before: byDay(growth.days).get(addDaysToISO(newest.day, -ago))?.people ?? null };
}

/** One line a day, newest first. A figure nobody read is an empty cell. */
export function dailyCsv(growth: Growth): string {
  const head = ["Day", "Accounts", "Attorney side", "Waiting", "Other", "Did not say", "Cases added", "Alerts asked", "Alerts confirmed", "Alerts stopped", "Visitors", "Page views", "Case lookups", "Receipt lookups", "Google clicks", "Google showings", "Active 7 days", "Active 30 days", "Quiet 30 days", "Accounts in all"];
  const lines = [...growth.days].reverse().map((d) =>
    [
      d.day,
      d.accounts.all,
      d.accounts.practice,
      d.accounts.waiting,
      d.accounts.other,
      d.accounts.unsaid,
      d.cases.all,
      d.alerts.asked,
      d.alerts.all,
      d.alerts.stopped,
      d.visits?.people,
      d.visits?.views,
      d.visits?.lookups,
      d.visits?.receiptLookups,
      d.visits?.googleClicks,
      d.visits?.googleShown,
      d.people?.active7,
      d.people?.active30,
      d.people?.quiet30,
      d.people?.total,
    ]
      .map((v) => v ?? "")
      .join(","),
  );
  return [head.join(","), ...lines].join("\n");
}
