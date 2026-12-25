import { MONTH_NAMES, fiscalYearOf, fiscalYearSpan, monthFromIndex, monthIndex } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

/**
 * DOL's decisions by month and by fiscal year, from one or more daily records. Pure.
 *
 * A record covers every day between its first and its last: a day with no row inside it is a day DOL decided nothing.
 * A day no record covers (between the quarterly file's end and our own check's start) is a day nobody counted, so its
 * month and its year say they're short rather than reading as slow ones.
 */

/** A month packed for the page: `YYYY-MM`, its decisions, and the days of it no record covers. */
export type DecidedMonth = readonly [month: string, total: number, uncounted: number];

export interface DecidedYear {
  fy: number;
  total: number;
  /** Days inside the year, up to the newest day held, that no record covers. */
  uncounted: number;
  /** Not every month of the year is held yet, or the record begins inside it. */
  partial: boolean;
  months: DecidedMonth[];
}

const lastDay = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();

/** Every month from the first day held to the last, in order. Each record's days run oldest to newest. */
export function decidedMonths(records: readonly (readonly { date: string; total: number }[])[]): DecidedMonth[] {
  const held = records.filter((r) => r.length > 0);
  if (held.length === 0) return [];
  const spans = held.map((r) => ({ from: r[0]!.date, to: r[r.length - 1]!.date }));
  const from = spans.reduce((a, s) => (s.from < a ? s.from : a), spans[0]!.from);
  const to = spans.reduce((a, s) => (s.to > a ? s.to : a), spans[0]!.to);
  const totals = new Map<string, number>();
  for (const r of held) for (const d of r) totals.set(d.date.slice(0, 7), (totals.get(d.date.slice(0, 7)) ?? 0) + d.total);
  const out: DecidedMonth[] = [];
  for (let i = monthIndex(from); i <= monthIndex(to); i++) {
    const month = monthFromIndex(i);
    let uncounted = 0;
    for (let day = 1; day <= lastDay(month); day++) {
      const iso = `${month}-${String(day).padStart(2, "0")}`;
      if (iso >= from && iso <= to && !spans.some((s) => iso >= s.from && iso <= s.to)) uncounted++;
    }
    out.push([month, totals.get(month) ?? 0, uncounted]);
  }
  return out;
}

/** The months grouped into fiscal years, oldest first. `through` is the newest day held. */
export function decidedYears(months: readonly DecidedMonth[], from: string, through: string): DecidedYear[] {
  const by = new Map<number, DecidedMonth[]>();
  for (const m of months) by.set(fiscalYearOf(m[0]), [...(by.get(fiscalYearOf(m[0])) ?? []), m]);
  return [...by].map(([fy, held]) => {
    const span = fiscalYearSpan(fy);
    return {
      fy,
      total: held.reduce((a, m) => a + m[1], 0),
      uncounted: held.reduce((a, m) => a + m[2], 0),
      // A record's first or last working day can fall a few days inside the year's own ends.
      partial: daysBetween(`${span.from}-01`, from) > 7 || daysBetween(through, `${span.to}-${lastDay(span.to)}`) > 7,
      months: held,
    };
  });
}

/** The newest whole year against the years before it, in one sentence; null without two whole years. */
export function decidedYearSaid(years: readonly DecidedYear[], count: (n: number) => string): string | null {
  const whole = years.filter((y) => !y.partial && y.uncounted === 0);
  const newest = whole.at(-1);
  const before = whole.at(-2);
  if (!newest || !before) return null;
  const said = `DOL decided ${count(newest.total)} PERM cases in FY${newest.fy}`;
  if (whole.length > 2 && whole.every((y) => y === newest || y.total < newest.total)) return `${said}, the most of any year since FY${whole[0]!.fy}.`;
  return `${said}, against ${count(before.total)} in FY${before.fy}.`;
}

/** "October 2025" for a packed month. */
export const decidedMonthName = (month: string) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
