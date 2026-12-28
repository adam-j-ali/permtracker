/**
 * A list of records in time (Dec 2026): its rows, and the figures that add up, by period and between two periods.
 *
 * A set's definition names its dates (records.ts RecordTime) and nothing else about time is per set. Each read is the
 * list's own conditions (whereOfRecords) with the window written into the date's filter, so a big table is read over the
 * same index its list uses. A period the data hasn't reached the end of is marked, and a comparison with one cuts both
 * periods to the same point, so a part period never reads as a fall.
 *
 * A plain module: the page, the route and the tests read it. The reads are src/lib/db/records.ts.
 */

import { monthIndex, monthFromIndex } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@/lib/time";

import { change, comparisonFor, type Change, type Preset } from "./compare";
import { bucketSql, DEFAULT_WINDOW_DAYS, GRAINS, periodLabel, periodOf, periodsCovering, type Grain, type Period } from "./periods";
import { countedSql, fieldOf, ROWS_FIGURE, recordSet, sumSql, timeFigures, whereOfRecords, type Finest, type Hidden, type RecordAsk, type RecordField, type RecordReader, type RecordSet } from "./records";

type Arg = string | number;

/** The comparisons a list offers: a cohort is DOL's alone (it needs a decision day beside a filing day). */
const PRESETS_BY_FINEST: Record<Finest, readonly Preset[]> = {
  day: ["previous", "last-year", "last-30", "fy-to-date"],
  month: ["previous", "last-year", "fy-to-date"],
  quarter: ["previous", "last-year", "fy-to-date"],
  fy: ["previous"],
};

export const presetsFor = (finest: Finest): readonly Preset[] => PRESETS_BY_FINEST[finest];

/** The grains a date printed to `finest` can be counted in: none finer, and fiscal years only where that's all it is. */
export const grainsFor = (finest: Finest): readonly Grain[] => (finest === "fy" ? ["fy"] : GRAINS.slice(GRAINS.indexOf(finest)));

/** The grain asked for where the date can be counted in it, else months, else the finest it can. */
export function grainFor(finest: Finest, asked: Grain): Grain {
  const offered = grainsFor(finest);
  return offered.includes(asked) ? asked : offered.includes("month") ? "month" : offered[0]!;
}

/** The date a search counts by: the one its address names, else the set's first. */
export function timeDateOf(set: RecordSet, ask: Pick<RecordAsk, "on">): { field: RecordField; finest: Finest } | null {
  const dates = set.time?.dates;
  if (!dates?.length) return null;
  const picked = dates.find((d) => d.field === ask.on) ?? dates[0]!;
  return { field: fieldOf(set, picked.field)!, finest: picked.finest };
}

/** The figure the bars show first: the address's, the set's, or the rows themselves. */
export const barsOf = (set: RecordSet, ask: Pick<RecordAsk, "bars">): string => ask.bars ?? set.time?.figure ?? ROWS_FIGURE;

/** A field holding a fiscal year, never a date: a choice of years from a first one. */
const isFiscal = (f: RecordField) => f.kind === "choice" && !!f.firstYear;

/** The expression for the first day each row's date stands for ("YYYY-MM-DD"), or for a month its first day. */
export function dayExpr(f: RecordField): string {
  if (isFiscal(f)) return `printf('%04d-10-01', CAST(${f.sql} AS INTEGER) - 1)`;
  if (f.stored === "month") return `${f.sql} || '-01'`;
  if (f.stored === "either") return `CASE WHEN length(${f.sql}) = 7 THEN ${f.sql} || '-01' ELSE ${f.sql} END`;
  return f.sql;
}

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const monthsBack = (day: string, months: number) => `${monthFromIndex(monthIndex(day.slice(0, 7)) - months + 1)}-01`;
const monthEnd = (day: string) => periodOf(day, "month").end;

/** The days a window holds; an end left open is null. */
export interface Window {
  from: string | null;
  to: string | null;
}

/**
 * The search narrowed to a window of the date, inside whatever the reader already picked; null when the two can't meet.
 * The window goes into the date's own filter, which each list reads by its own index.
 */
export function narrowedTo(ask: RecordAsk, f: RecordField, window: Window): RecordAsk | null {
  if (!window.from && !window.to) return ask;
  const picked = ask.filters[f.key] ?? [];
  if (isFiscal(f)) {
    const fromFy = window.from ? Number(periodOf(window.from, "fy").end.slice(0, 4)) : f.firstYear!;
    const toFy = window.to ? Number(periodOf(window.to, "fy").end.slice(0, 4)) : fromFy + 100;
    const years: string[] = [];
    for (let y = fromFy; y <= Math.min(toFy, 2100); y++) years.push(String(y));
    const both = picked.length ? picked.filter((y) => years.includes(y)) : years;
    return both.length ? { ...ask, filters: { ...ask.filters, [f.key]: both } } : null;
  }
  const [lo = "", hi = ""] = picked[0]?.split("..") ?? [];
  // One day written alone is both ends.
  const [pickedFrom, pickedTo] = picked[0]?.includes("..") ? [lo, hi] : [picked[0] ?? "", picked[0] ?? ""];
  const from = [window.from ?? "", pickedFrom].sort().at(-1)!;
  const to = [window.to ?? "9999-12-31", pickedTo || "9999-12-31"].sort()[0]!;
  if (from && from > to) return null;
  return { ...ask, filters: { ...ask.filters, [f.key]: [`${from}..${to === "9999-12-31" ? "" : to}`] } };
}

/**
 * A set that counts every row twice (by country and by consulate) starts on one way of counting; a time view keeps it
 * when the address leaves it out, so a bar never doubles.
 */
function startedWith(set: RecordSet, ask: RecordAsk): RecordAsk {
  const filters = { ...ask.filters };
  for (const [key, values] of Object.entries(set.start?.filters ?? {})) filters[key] ??= values;
  return { ...ask, filters };
}

interface TimePlan {
  sql: string;
  args: Arg[];
  refused: string[];
  empty: boolean;
}

/**
 * The read of one window: the rows and each figure, by period of `grain`, or all together when `grain` is null. A
 * figure a publisher left out of a row is empty for that period, never a total short of a row.
 */
export function planRecordTime(
  ask: RecordAsk,
  text: string | null,
  grain: Grain | null,
  window: Window,
  hidden: Hidden = {},
): TimePlan {
  const set = recordSet(ask.set)!;
  const date = timeDateOf(set, ask)!;
  const narrowed = narrowedTo(startedWith(set, ask), date.field, window);
  if (!narrowed) return { sql: "", args: [], refused: [], empty: true };
  // The window is in the date's filter, so a list read a few values of that date at a time isn't cut to its newest.
  const where = whereOfRecords(narrowed, text, null, hidden);
  const figures = timeFigures(set);
  const counted = countedSql(set);
  const columns = [`${dayExpr(date.field)} AS d`, ...(counted ? [`${counted} AS counted`] : []), ...figures.map((f) => `${f.sql} AS m_${f.key}`)].join(", ");
  const inner = `SELECT ${columns} FROM ${set.from ?? set.table}${where.parts.length ? ` WHERE ${where.parts.join(" AND ")}` : ""}`;
  const sums = figures.map((f) => `${sumSql(f, `m_${f.key}`, counted ? "counted" : null)} AS sum_${f.key}`);
  const measures = ["COUNT(*) AS n", ...sums].join(", ");
  // A day or a week needs a whole day: a row printed to the month alone is left out of those.
  const dated = grain === "day" || grain === "week" ? "length(d) = 10" : "d <> ''";
  const sql =
    grain === null
      ? `SELECT ${measures} FROM (${inner})`
      : `SELECT CASE WHEN d IS NOT NULL AND ${dated} THEN ${bucketSql(grain, "d")} END AS p, ${measures} FROM (${inner}) GROUP BY p`;
  return { sql, args: where.args, refused: where.refused, empty: where.empty };
}

/** The most months of a date one read holds, for a list its bound keeps to a few months or years at a time. */
function spanMonths(set: RecordSet, f: RecordField): number | null {
  const bound = set.bound;
  if (!bound || bound.field !== f.key) return null;
  if (bound.span) return bound.span;
  return isFiscal(f) ? bound.max * 12 : null;
}

/** What the data holds, by the date counted by: its first day and the last day it reaches. */
export interface Held {
  since: string | null;
  asOf: string | null;
}

export interface TimeFigure {
  key: string;
  label: string;
}

/** The figures a set's time view shows: the rows, then each sum that adds up. */
export function figureLabels(set: RecordSet): TimeFigure[] {
  return [{ key: ROWS_FIGURE, label: set.many.charAt(0).toUpperCase() + set.many.slice(1) }, ...timeFigures(set).map((f) => ({ key: f.key, label: f.label }))];
}

/** Each figure's value in one period: the rows and every sum; null where a publisher left a figure out. */
export type Figures = Record<string, number | null>;

function figuresOf(set: RecordSet, row: Record<string, unknown> | undefined): Figures {
  const out: Figures = { [ROWS_FIGURE]: Number(row?.n ?? 0) || 0 };
  for (const f of timeFigures(set)) {
    const v = row?.[`sum_${f.key}`];
    // No rows is nothing; a held sum is empty only where the rows exist and one lacks it.
    out[f.key] = v === null || v === undefined ? (f.held && Number(row?.n ?? 0) > 0 ? null : 0) : Number(v);
  }
  return out;
}

export interface TimePoint {
  period: Period;
  label: string;
  /** The data hasn't reached the period's end yet: its figures are still growing. */
  current: boolean;
  figures: Figures;
}

export interface RecordSeries {
  set: string;
  /** The date field counted by. */
  date: string;
  grain: Grain;
  points: TimePoint[];
  held: Held;
  /** Rows with no date to count by. */
  undated: number;
  /** Why the bars start where they do, when the window was chosen for the reader. */
  note?: string;
  refused: string[];
}

export async function recordSeries(
  ask: RecordAsk,
  text: string | null,
  asked: Grain,
  held: Held,
  read: RecordReader,
  hidden: Hidden = {},
): Promise<RecordSeries> {
  const set = recordSet(ask.set)!;
  const date = timeDateOf(set, ask)!;
  const grain = grainFor(date.finest, asked);
  const base = { set: set.key, date: date.field.key, grain, held };
  if (!held.asOf) return { ...base, points: [], undated: 0, refused: [] };
  const asOf = held.asOf;
  const picked = !!ask.filters[date.field.key]?.length;
  const notes: string[] = [];
  let from: string | null = null;
  const days = DEFAULT_WINDOW_DAYS[grain];
  if (days && !picked) {
    from = addDays(asOf, 1 - days);
    notes.push(`The last ${grain === "day" ? "90 days" : "two years"}. Set a ${date.field.label.toLowerCase()} range in the filters to see others.`);
  }
  const span = spanMonths(set, date.field);
  if (span) {
    const limit = monthsBack(asOf, span);
    if (!from || limit > from) {
      if (!picked) notes.push(`${set.label} are read ${span} months at a time: the newest are shown.`);
      from = limit;
    }
  }
  // Dates past the newest data (an end of a ban, a date set ahead) aren't a period still coming.
  const plan = planRecordTime(ask, text, grain, { from, to: asOf }, hidden);
  if (plan.empty) return { ...base, points: [], undated: 0, refused: plan.refused, note: notes[0] };
  const rows = await read(plan.sql, plan.args);
  const by = new Map(rows.filter((r) => r.p !== null && r.p !== undefined).map((r) => [String(r.p), r]));
  const undated = Number(rows.find((r) => r.p === null || r.p === undefined)?.n ?? 0);
  const starts = [...by.keys()].sort();
  const first = from && from > (held.since ?? "") ? from : starts[0];
  const points =
    !first || !starts.length
      ? []
      : periodsCovering(first, asOf < (starts.at(-1) ?? asOf) ? starts.at(-1)! : asOf, grain).map((period) => ({
          period,
          label: periodLabel(period),
          current: period.end > asOf,
          figures: figuresOf(set, by.get(period.start)),
        }));
  return { ...base, points, undated, refused: plan.refused, ...(notes.length ? { note: notes.join(" ") } : {}) };
}

export interface TimeSide {
  period: Period;
  label: string;
  figures: Figures;
}

export interface RecordCompare {
  set: string;
  date: string;
  preset: Preset;
  label: string;
  toDate: boolean;
  held: Held;
  base: TimeSide;
  against: TimeSide;
  /** Each figure's change, base over against. */
  change: Record<string, Change | null>;
  /** True when the earlier period starts before the data does: its figures are part of what happened. */
  beforeData: boolean;
  refused: string[];
}

export interface CompareRequest {
  preset: Preset;
  grain: Grain;
  /** A day in the period to centre on; the newest data when left out. */
  focus: string | null;
}

export async function recordCompare(
  ask: RecordAsk,
  text: string | null,
  request: CompareRequest,
  held: Held,
  read: RecordReader,
  hidden: Hidden = {},
): Promise<RecordCompare> {
  const set = recordSet(ask.set)!;
  const date = timeDateOf(set, ask)!;
  if (!presetsFor(date.finest).includes(request.preset)) throw new Error(`"${request.preset}" isn't a comparison these dates take`);
  if (!held.asOf) throw new Error("This list holds no dates to compare");
  const asOf = held.asOf;
  const focus = periodOf(request.focus ?? asOf, grainFor(date.finest, request.grain));
  // A period the data has reached the end of is whole: it's read as of the day after, so nothing is cut.
  const today = asOf >= focus.end ? addDays(asOf, 1) : asOf;
  const c = comparisonFor(request.preset, focus, today);
  // Data printed to a month or a quarter has no days inside one to cut at.
  const against = c.toDate && date.finest !== "day" ? { ...c.against, end: monthEnd(c.against.end) } : c.against;
  const refused = new Set<string>();
  const side = async (period: Period): Promise<TimeSide> => {
    const plan = planRecordTime(ask, text, null, { from: period.start, to: period.end }, hidden);
    plan.refused.forEach((r) => refused.add(r));
    const rows = plan.empty ? [] : await read(plan.sql, plan.args);
    return { period, label: periodLabel(period), figures: figuresOf(set, rows[0]) };
  };
  const [baseSide, againstSide] = await Promise.all([side(c.base), side(against)]);
  const changes = Object.fromEntries(
    Object.keys(baseSide.figures).map((k) => {
      const [now, before] = [baseSide.figures[k], againstSide.figures[k]];
      return [k, now === null || before === null || now === undefined || before === undefined ? null : change(now, before)];
    }),
  );
  return {
    set: set.key,
    date: date.field.key,
    preset: request.preset,
    label: c.label,
    toDate: c.toDate,
    held,
    base: baseSide,
    against: againstSide,
    change: changes,
    beforeData: !!held.since && against.start < held.since,
    refused: [...refused],
  };
}
