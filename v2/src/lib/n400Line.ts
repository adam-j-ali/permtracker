/**
 * When a civilian N-400 filed on one day at one field office comes up, if the office decides cases in the order they
 * were filed: how many are ahead of it, and the day that line clears at three speeds the office has really worked at.
 *
 * Two files of USCIS's own go in: its quarterly N-400 counts by field office (`uscis_n400_offices`) and its monthly
 * report to Congress (`uscis_monthly_forms`, the whole country). A quarter's counts are split into months by the
 * country's, because filings bunch: 169,159 people filed in October 2025 and 41,478 in November. The months since the
 * newest quarter are the country's, at the share the office had of that quarter.
 *
 * It's a line's arithmetic, never a promise: USCIS decides some cases early and holds others back (the sample's share
 * by filing month says how many), and an office's speed changes. So the answer is always the three days together, and
 * `replay` runs the same sum from an earlier quarter, which is what shows how far off it can be.
 *
 * Plain module.
 */

import { shiftMonth } from "@convex/lib/months";

/** One office's civilian counts for one quarter; a cell USCIS withholds is null. */
export interface N400Quarter {
  /** The quarter's last day. */
  end: string;
  received: number | null;
  decided: number | null;
  pending: number | null;
}

/** The whole country's N-400s in one month. */
export interface CountryMonth {
  month: string;
  received: number;
  decided: number;
}

interface FullQuarter {
  end: string;
  received: number;
  decided: number;
  pending: number;
}

type OfficeMonth = CountryMonth;

export type SpeedKey = "now" | "year" | "before";

export interface LineSpeed {
  key: SpeedKey;
  /** Decisions a month. */
  perMonth: number;
  /** The first and last month it was measured over. */
  from: string;
  to: string;
  /** The month the line reaches the filing day at this speed. */
  reaches: string;
  /** Months from the last counted day until then. */
  months: number;
}

export interface N400Line {
  /** Cases filed before this one and still waiting at the end of `countedTo`; 0 when the line has passed the day. */
  ahead: number;
  /** Every civilian case waiting at the office in the newest quarter, and that quarter's last day. */
  waiting: number;
  quarterEnd: string;
  /** The last month the count carries: USCIS's newest monthly report. */
  countedTo: string;
  /** Soonest first; empty when the line has passed the day. */
  speeds: LineSpeed[];
}

/** An average month, in days. */
const MONTH_DAYS = 30.4375;
const YEAR = 12;

const daysIn = (month: string): number => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
const sum = (rows: readonly OfficeMonth[], of: "received" | "decided"): number => rows.reduce((n, r) => n + r[of], 0);
const quarterMonths = (end: string): string[] => [-2, -1, 0].map((d) => shiftMonth(end.slice(0, 7), d));
const isFull = (q: N400Quarter): q is FullQuarter => q.received !== null && q.decided !== null && q.pending !== null;

/** The newest run of quarters with every count printed and none missing between, oldest first. */
function unbroken(quarters: readonly N400Quarter[]): FullQuarter[] {
  const out: FullQuarter[] = [];
  for (const q of [...quarters].sort((a, b) => b.end.localeCompare(a.end))) {
    const next = out[0];
    if (!isFull(q) || (next && shiftMonth(q.end.slice(0, 7), 3) !== next.end.slice(0, 7))) break;
    out.unshift(q);
  }
  return out;
}

/** The office month by month, through the country's newest month. Null when a month of the country's is missing. */
function officeMonths(quarters: readonly FullQuarter[], country: ReadonlyMap<string, CountryMonth>): OfficeMonth[] | null {
  const out: OfficeMonth[] = [];
  let share = { received: 0, decided: 0 };
  for (const q of quarters) {
    const months = quarterMonths(q.end).map((m) => country.get(m));
    if (!months.every((m) => m !== undefined)) return null;
    const [received, decided] = [sum(months, "received"), sum(months, "decided")];
    if (received === 0 || decided === 0) return null;
    share = { received: q.received / received, decided: q.decided / decided };
    out.push(...months.map((m) => ({ month: m.month, received: m.received * share.received, decided: m.decided * share.decided })));
  }
  for (let m = shiftMonth(out.at(-1)!.month, 1); country.has(m); m = shiftMonth(m, 1)) {
    const { received, decided } = country.get(m)!;
    out.push({ month: m, received: received * share.received, decided: decided * share.decided });
  }
  return out;
}

/** The month `months` average months after the end of `month`. */
function monthAfter(month: string, months: number): string {
  const end = Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0);
  return new Date(end + months * MONTH_DAYS * 86_400_000).toISOString().slice(0, 7);
}

/**
 * The line in front of a case filed on `filed`. Null when the office's newest quarter is withheld, or there isn't a
 * year of counts to measure a speed on.
 */
export function n400Line(quarters: readonly N400Quarter[], country: readonly CountryMonth[], filed: string): N400Line | null {
  const run = unbroken(quarters);
  const newest = run.at(-1);
  const months = newest && officeMonths(run, new Map(country.map((m) => [m.month, m])));
  if (!newest || !months || months.length < YEAR) return null;

  const [filedMonth, quarterMonth, countedTo] = [filed.slice(0, 7), newest.end.slice(0, 7), months.at(-1)!.month];
  // Of the filing month's cases, the share that came in after this one.
  const later = (m: OfficeMonth): number =>
    m.month > filedMonth ? m.received : m.month < filedMonth ? 0 : m.received * (1 - (Number(filed.slice(8, 10)) - 1) / daysIn(m.month));
  const waitingAtEnd = newest.pending + months.filter((m) => m.month > quarterMonth).reduce((n, m) => n + m.received - m.decided, 0);
  const ahead = Math.max(0, Math.round(waitingAtEnd - months.reduce((n, m) => n + later(m), 0)));

  const speed = (key: SpeedKey, over: readonly OfficeMonth[]): LineSpeed[] => {
    const perMonth = sum(over, "decided") / over.length;
    if (over.length === 0 || perMonth <= 0) return [];
    const away = ahead / perMonth;
    return [{ key, perMonth, from: over[0]!.month, to: over.at(-1)!.month, reaches: monthAfter(countedTo, away), months: away }];
  };
  const speeds = [
    ...speed("now", months.filter((m) => quarterMonths(newest.end).includes(m.month))),
    ...speed("year", months.slice(-YEAR)),
    ...(months.length >= 2 * YEAR ? speed("before", months.slice(-2 * YEAR, -YEAR)) : []),
  ];
  return { ahead, waiting: newest.pending, quarterEnd: newest.end, countedTo, speeds: ahead === 0 ? [] : speeds.sort((a, b) => a.months - b.months) };
}

export interface LineReplay {
  /** The day the sum is run from: a past quarter's last day, for someone who filed that day. */
  on: string;
  /** Months until the line cleared, as the speed of the year before that day said it would. */
  said: number;
  /** Months it took; null when it still hadn't cleared by the last counted month. */
  took: number | null;
  /** Months between that day and the last counted one. */
  since: number;
}

/** The same sum run from the quarter ending `on`, beside what the office did afterwards. */
export function replay(quarters: readonly N400Quarter[], country: readonly CountryMonth[], on: string): LineReplay | null {
  const run = unbroken(quarters);
  const months = run.length > 0 ? officeMonths(run, new Map(country.map((m) => [m.month, m]))) : null;
  const then = run.find((q) => q.end === on);
  const at = months?.findIndex((m) => m.month === on.slice(0, 7)) ?? -1;
  if (!months || !then || at < YEAR - 1) return null;
  const pace = sum(months.slice(at - YEAR + 1, at + 1), "decided") / YEAR;
  if (pace <= 0) return null;
  const after = months.slice(at + 1);
  let [left, took]: [number, number | null] = [then.pending, null];
  for (const [i, m] of after.entries()) {
    if (m.decided >= left) {
      took = i + left / m.decided;
      break;
    }
    left -= m.decided;
  }
  return { on, said: then.pending / pace, took, since: after.length };
}
