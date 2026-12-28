/**
 * The admin Analytics tab's sums over `Growth.days` (convex/lib/growthShape.ts). Pure.
 *
 * A comparison never sets part of a day against a whole one: the day that's still running, and its counterpart a day,
 * week or month earlier, are both counted up to the same Eastern hour. A period that reaches back before the rows
 * do compares with nothing (null), and a figure nobody read is left out, never counted as zero.
 */
import type { AlertFormSteps, AlertKind, Growth, GrowthDay } from "@convex/lib/growthShape";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { mondayOf } from "@convex/lib/growth";
import { daysBetween, easternDay, easternHour } from "@convex/lib/time";

export type HourlyKey = "accounts" | "cases" | "alerts";

export const byDay = (days: readonly GrowthDay[]): ReadonlyMap<string, GrowthDay> => new Map(days.map((d) => [d.day, d]));

const upTo = (byHour: readonly number[], hour: number) => byHour.slice(0, hour + 1).reduce((a, b) => a + b, 0);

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

export type ChartMetric = "accounts" | "cases" | "alerts" | "views" | "lookups" | "receipts" | "typed" | "blocks";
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
    case "views":
      return row.visits?.views ?? null;
    case "lookups":
      return row.visits?.lookups ?? null;
    case "receipts":
      return row.visits?.receiptLookups ?? null;
    case "typed":
      return row.receipts?.typed ?? null;
    case "blocks":
      return row.receipts?.blocks ?? null;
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
  /** On the day grain, the same weekday a week before; null when not read, and always null for weeks and months. */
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
  // A week or a month is already beside the one before it, so only a day carries a mark: its weekday a week earlier.
  const map = byDay(growth.days);
  const weekBefore = (day: string) => {
    const row = map.get(addDaysToISO(day, -7));
    return row ? metricOf(row, metric) : null;
  };
  return all.slice(all.length - count).map((b) => ({ ...b, before: grain === "day" ? weekBefore(b.start) : null }));
}

export interface SpanChange {
  /** What was counted in the span; null when not one of its days was. */
  total: number | null;
  /** The figures to set side by side; null when a day of either span can't be read. */
  compared: { now: number; before: number } | null;
  /** How many days, weeks or months the span is. */
  length: number;
  /** A figure with no hours is counted to yesterday, so part of a day never stands against a whole one. */
  toYesterday: boolean;
  /** False when a day of the span itself couldn't be read, so the total is only what was counted. */
  whole: boolean;
}

/** `months` months before the 1st of a month. */
function monthsBack(first: string, months: number): string {
  const total = Number(first.slice(0, 4)) * 12 + Number(first.slice(5, 7)) - 1 - months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}-01`;
}

/** What the chart draws, set against the same length of time just before it. */
export function spanChange(growth: Growth, metric: ChartMetric, grain: Grain, range: Range): SpanChange {
  const map = byDay(growth.days);
  const today = easternDay(growth.now);
  const length = columnsIn(range, grain);
  const hourly: HourlyKey | null = metric === "accounts" || metric === "cases" || metric === "alerts" ? metric : null;

  const first =
    grain === "day" ? addDaysToISO(today, 1 - length) : grain === "week" ? addDaysToISO(mondayOf(today), -7 * (length - 1)) : monthsBack(firstOfMonth(today), length - 1);
  const current = daysThrough(first, today);
  const previous =
    grain === "month"
      ? daysThrough(monthsBack(first, length), addDaysToISO(first, -1))
      : current.map((day) => addDaysToISO(day, grain === "day" ? -length : -7 * length));
  const cut = current.length > previous.length ? previous.length : current.length - 1;
  const toYesterday = hourly === null;

  const counted = toYesterday ? current.slice(0, -1) : current;
  const values = counted.map((day) => {
    const row = map.get(day);
    return row ? metricOf(row, metric) : null;
  });
  const read = values.filter((v): v is number => v !== null);
  const whole = read.length === counted.length;
  const total = read.length === 0 ? null : read.reduce((a, b) => a + b, 0);

  let compared: SpanChange["compared"] = null;
  if (hourly) {
    const c = compare(map, hourly, current, previous, cut, easternHour(growth.now));
    if (whole && c.before !== null) compared = { now: c.now, before: c.before };
  } else if (whole && total !== null) {
    const before = previous.slice(0, cut).map((day) => {
      const row = map.get(day);
      return row ? metricOf(row, metric) : null;
    });
    if (before.every((v): v is number => v !== null)) compared = { now: total, before: before.reduce((a, b) => a + b, 0) };
  }
  return { total, compared, length, toYesterday, whole };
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
  { key: "lookups", label: "Lookups, case and receipt", of: (r) => (r.visits && r.visits.lookups !== null && r.visits.receiptLookups !== null ? r.visits.lookups + r.visits.receiptLookups : null) },
  { key: "asked", label: "Alerts asked for", of: (r) => r.alerts.asked },
  { key: "confirmed", label: "Alerts confirmed", of: (r) => r.alerts.all },
  { key: "accounts", label: "Accounts made", of: (r) => r.accounts.all },
  { key: "cases", label: "Cases added", of: (r) => r.cases.all },
];

/** One alert over some days: its form's steps, and how many of its alerts were confirmed, by the form or any other way. */
export interface AlertPath extends AlertFormSteps {
  kind: AlertKind;
  confirmed: number;
}

/** Every alert with a form, the most sent first; null until each of the days has its forms counted. */
export function alertPaths(rows: readonly GrowthDay[] | null): AlertPath[] | null {
  if (!rows?.every((r) => r.visits?.forms)) return null;
  const paths = new Map<AlertKind, AlertPath>();
  for (const r of rows) {
    for (const [kind, steps] of Object.entries(r.visits!.forms!) as Array<[AlertKind, AlertFormSteps]>) {
      const p = paths.get(kind) ?? { kind, seen: 0, started: 0, sent: 0, confirmed: 0 };
      paths.set(kind, { ...p, seen: p.seen + steps.seen, started: p.started + steps.started, sent: p.sent + steps.sent });
    }
  }
  return [...paths.values()]
    .map((p) => ({ ...p, confirmed: rows.reduce((n, r) => n + (r.alerts.byKind[p.kind] ?? 0), 0) }))
    .sort((a, b) => b.sent - a.sent || b.seen - a.seen);
}

/** The newest reading of who's active, and the one `ago` days before it. */
export function peopleChange(growth: Growth, ago: number): { now: GrowthDay["people"]; before: GrowthDay["people"] } {
  const newest = [...growth.days].reverse().find((d) => d.people !== null);
  if (!newest) return { now: null, before: null };
  return { now: newest.people, before: byDay(growth.days).get(addDaysToISO(newest.day, -ago))?.people ?? null };
}

/** One line a day, newest first. A figure nobody read is an empty cell. */
export function dailyCsv(growth: Growth): string {
  const head = ["Day", "Accounts", "Attorney side", "Waiting", "Other", "Did not say", "Cases added", "Alerts asked", "Alerts confirmed", "Alerts stopped", "Page views", "Case lookups", "Receipt lookups", "New receipts typed", "Blocks asked for", "Active 7 days", "Active 30 days", "Quiet 30 days", "Accounts in all"];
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
      d.visits?.views,
      d.visits?.lookups,
      d.visits?.receiptLookups,
      d.receipts?.typed,
      d.receipts?.blocks,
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
