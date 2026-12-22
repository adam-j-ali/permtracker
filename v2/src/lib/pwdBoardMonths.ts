/**
 * The wage request board's period bars (/pwd-cases, U1 stage 4): PERM wage requests by the period they were FILED in
 * (how those requests stand now, by our check of DOL's case-status service) or the period DOL DECIDED them in (DOL's
 * published files), by month, quarter or federal fiscal year, each against the period before and a year earlier; and a
 * filing month's days, for the month opened in place.
 *
 * OWNS: folding those records into the board's periods. Periods, their names and their spans are the shared ones
 * (src/lib/search/periods.ts, BOARD_SPANS), and the bars are the PERM board's shape (src/lib/boardMonths.ts), so the two
 * boards name, draw and compare a period alike.
 *
 * WHAT THE RECORD COVERS. Our check holds every request from the first month it walked whole; before it the months are
 * slivers (a few hundred of a month's thousands), so the filed bars start at the first month holding a quarter of the
 * busiest (src/lib/filingMonths.ts, the rule FilingMonthBars draws by), and a period that starts before that month is
 * left out, never drawn short. DOL's files time each month with 500 or more determinations (build_wait_trends.py,
 * withdrawals left out): a month inside them with fewer (October 2025, the shutdown) is a gap, never a zero, and a
 * period holding one names it and is set against nothing.
 */

import { BOARD_SPANS, type BarCompare, type BoardBar, type BoardGrain } from "@/lib/boardMonths";
import { chartMonths } from "@/lib/filingMonths";
import { dayDecided } from "@/lib/pwdLine";
import { periodLabel, periodOf, isCurrent, shiftPeriod, type Period } from "@/lib/search/periods";

/** A filing month as DOL's case-status service holds it (the live summary's PERM block). */
export interface FiledMonth {
  month: string;
  total: number;
  pending: number;
}

/** DOL's files by the month they decided in: the wait trend's months (perm_docs['pwd_wait_trend']). */
export interface DecidedFiles {
  filesThrough: string;
  months: readonly { m: string; n: number }[];
}

const MONTH = /^\d{4}-\d{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const firstOfMonth = (ym: string) => `${ym}-01`;

/** The newest periods of `grain` from the one holding `from` to the one holding `to`, each held whole from `from`. */
function whole(from: string, to: string, grain: BoardGrain): Period[] {
  const out: Period[] = [];
  let p = periodOf(to, grain);
  for (let i = 0; i < BOARD_SPANS[grain] && p.start >= from; i++, p = shiftPeriod(p, -1)) out.unshift(p);
  return out;
}

const lastYearOf = (p: Period, grain: BoardGrain) => shiftPeriod(p, grain === "month" ? -12 : grain === "quarter" ? -4 : -1);

const bar = (p: Period, fields: Partial<BoardBar>): BoardBar => ({
  key: p.start,
  label: periodLabel(p),
  certified: 0,
  denied: 0,
  withdrawn: 0,
  decided: 0,
  waiting: 0,
  total: 0,
  current: false,
  front: false,
  href: null,
  previous: null,
  lastYear: null,
  through: null,
  ...fields,
});

/** How a record's filing months are read, where the default (slivers left off by chartMonths) doesn't fit. */
export interface FiledBarsOptions {
  /**
   * The first month the record holds whole ("YYYY-MM"): the bars start there, never trimmed. A seasonal record dips
   * for months on end (H-2B filings fall from 10,573 in January to 81 in May), which chartMonths would take for slivers.
   */
  wholeFrom?: string;
  /**
   * Months the record is known to run short in ("YYYY-MM"). A period holding one is set against nothing, and nothing
   * is set against it; it names them (`uncounted`), or `label` when only part of each month is missing ("H-2A
   * applications"). A period whose months are all short, with no `label`, is a gap: an empty frame, never a zero.
   */
  notCounted?: { months: ReadonlySet<string>; label?: string };
}

/** The months a period holds, "YYYY-MM", oldest first. */
function monthsOf(p: Period): string[] {
  const out: string[] = [];
  for (let m = periodOf(p.start, "month"); m.start <= p.end; m = shiftPeriod(m, 1)) out.push(m.start.slice(0, 7));
  return out;
}

/**
 * Filed lens: each period's PERM wage requests and how they stand now, decided or still waiting. `frontMonth` is the
 * filing month DOL is deciding ("YYYY-MM"), `today` the Eastern day.
 */
export function pwdFiledBars(
  months: readonly FiledMonth[],
  grain: BoardGrain,
  frontMonth: string | null,
  today: string,
  opts: FiledBarsOptions = {},
): BoardBar[] {
  const short = opts.notCounted?.months ?? new Set<string>();
  const real = months.filter((m) => MONTH.test(m.month) && (m.total > 0 || short.has(m.month)));
  const wholeFrom = opts.wholeFrom && MONTH.test(opts.wholeFrom) ? opts.wholeFrom : null;
  const held = wholeFrom
    ? [...real].filter((m) => m.month >= wholeFrom).sort((a, b) => (a.month < b.month ? -1 : 1))
    : chartMonths(real, BOARD_SPANS.month);
  if (held.length === 0) return [];
  const from = firstOfMonth(wholeFrom ?? held[0]!.month);
  const inside = (p: Period) => held.filter((m) => firstOfMonth(m.month) >= p.start && firstOfMonth(m.month) <= p.end);
  const shortIn = (p: Period) => monthsOf(p).filter((m) => short.has(m));
  const filedIn = (p: Period) => inside(p).reduce((n, m) => n + m.total, 0);
  const against = (p: Period): BarCompare | null =>
    p.start >= from && shortIn(p).length === 0 ? { label: periodLabel(p), total: filedIn(p) } : null;

  return whole(from, firstOfMonth(held.at(-1)!.month), grain).map((p) => {
    const ms = inside(p);
    const missing = shortIn(p);
    const gap = missing.length > 0 && !opts.notCounted?.label && missing.length === monthsOf(p).length;
    const total = gap ? 0 : ms.reduce((n, m) => n + m.total, 0);
    const waiting = gap ? 0 : ms.reduce((n, m) => n + Math.min(m.pending, m.total), 0);
    const current = isCurrent(p, today);
    const uncounted = opts.notCounted?.label ? [opts.notCounted.label] : missing.map((m) => periodLabel(periodOf(`${m}-01`, "month")));
    return bar(p, {
      total,
      waiting,
      decided: total - waiting,
      current,
      front: frontMonth !== null && firstOfMonth(frontMonth) >= p.start && firstOfMonth(frontMonth) <= p.end,
      ...(gap ? { gap: true } : {}),
      ...(missing.length ? { uncounted } : {}),
      // A period still taking filings has no whole count to set against another, and a short one none at all.
      previous: current || missing.length ? null : against(shiftPeriod(p, -1)),
      lastYear: current || missing.length ? null : against(lastYearOf(p, grain)),
    });
  });
}

/**
 * The last month DOL's files hold whole: the month of `filesThrough`, or the one before when it ends mid-month, as its
 * first day; null for a stamp that isn't a day. The step page's record of determinations reads the files to it.
 */
export function lastWholeMonth(filesThrough: string): string | null {
  if (!DAY.test(filesThrough)) return null;
  const month = periodOf(filesThrough, "month");
  return month.end === filesThrough ? month.start : shiftPeriod(month, -1).start;
}

/**
 * Decided lens: each period's determinations on PERM wage requests, from DOL's files, through their last whole month.
 * Null (no file read) draws nothing.
 */
export function pwdDecidedBars(files: DecidedFiles | null, grain: BoardGrain): BoardBar[] {
  const counted = new Map((files?.months ?? []).filter((m) => MONTH.test(m.m) && m.n >= 0).map((m) => [m.m, m.n]));
  const firstKey = [...counted.keys()].sort()[0];
  const lastStart = files ? lastWholeMonth(files.filesThrough) : null;
  if (!firstKey || !lastStart) return [];
  const from = firstOfMonth(firstKey);
  const lastEnd = periodOf(lastStart, "month").end;
  const held = (p: Period) => p.start >= from && p.end <= lastEnd;
  // A period's months: those the files count, and those inside the record they don't.
  const read = (p: Period) => {
    let total = 0;
    const uncounted: string[] = [];
    for (let m = periodOf(p.start, "month"); m.start <= p.end; m = shiftPeriod(m, 1)) {
      const n = counted.get(m.start.slice(0, 7));
      if (n === undefined) uncounted.push(periodLabel(m));
      else total += n;
    }
    return { total, uncounted };
  };
  const against = (p: Period): BarCompare | null => {
    if (!held(p)) return null;
    const r = read(p);
    return r.uncounted.length ? null : { label: periodLabel(p), total: r.total };
  };

  const periods = whole(from, lastStart, grain).filter((p) => p.end <= lastEnd);
  return periods.map((p) => {
    const r = read(p);
    const gap = r.uncounted.length > 0 && r.total === 0;
    const own = r.uncounted.length === 0;
    return bar(p, {
      total: r.total,
      decided: r.total,
      ...(gap ? { gap: true } : {}),
      ...(r.uncounted.length ? { uncounted: r.uncounted } : {}),
      previous: own ? against(shiftPeriod(p, -1)) : null,
      lastYear: own ? against(lastYearOf(p, grain)) : null,
    });
  });
}

/** One filing day of a month opened in place: requests filed, how many are decided and how many still in process. */
export interface FilingDay {
  date: string;
  filed: number;
  waiting: number;
  decided: number;
}

/**
 * A filing month's days, from our check's count of requests filed each day and still in process each day
 * (perm_docs['pwd_day_queue']). Null when the record doesn't reach the month's first day or holds none of its days.
 */
export function filingMonthDays(
  filedByDay: readonly (readonly [string, number])[],
  inProcessByDay: readonly (readonly [string, number])[],
  month: string,
): FilingDay[] | null {
  const days = [...filedByDay].filter(([d]) => DAY.test(d)).sort(([a], [b]) => (a < b ? -1 : 1));
  const first = days[0]?.[0];
  if (!first || !MONTH.test(month) || firstOfMonth(month) < first) return null;
  const waiting = new Map(inProcessByDay);
  const out = days
    .filter(([d]) => d.slice(0, 7) === month)
    .map(([date, filed]) => {
      const decided = dayDecided(filed, waiting.get(date) ?? 0);
      return { date, filed, waiting: filed - decided, decided };
    });
  return out.length ? out : null;
}

/** DOL's words for a finished wage request that isn't a determination, a redetermination or an appeal's outcome. */
const NOT_ISSUED: Readonly<Record<string, "withdrawn" | "denied" | "returned">> = {
  WITHDRAWN: "withdrawn",
  DENIED: "denied",
  "RETURNED UNPROCESSED": "returned",
};

/**
 * How a filing month's requests stand by our check: issued, still open, denied, withdrawn and returned unprocessed.
 * Null when the summary predates the finished split, or has nothing for the month.
 */
export function pwdMonthOutcomes(
  perm: { openByMonth: Record<string, Record<string, number>>; closedByMonth?: Record<string, Record<string, number>> } | undefined,
  month: string,
): { label: string; n: number }[] | null {
  const closed = perm?.closedByMonth?.[month];
  const open = perm?.openByMonth[month];
  if (!perm?.closedByMonth || (!closed && !open)) return null;
  const counts = { issued: 0, withdrawn: 0, denied: 0, returned: 0 };
  for (const [status, n] of Object.entries(closed ?? {})) counts[NOT_ISSUED[status] ?? "issued"] += n;
  return [
    { label: "Issued", n: counts.issued },
    { label: "Still open", n: Object.values(open ?? {}).reduce((a, b) => a + b, 0) },
    { label: "Denied", n: counts.denied },
    { label: "Withdrawn", n: counts.withdrawn },
    { label: "Returned unprocessed", n: counts.returned },
  ];
}

/** The wage requests that aren't PERM's (H-1B, H-1B1 and E-3 jobs): how many wait, and each filing month's. */
export interface OtherJobsRequests {
  pending: number;
  months: FiledMonth[];
}

/**
 * The whole table less its PERM block, month by month. Null without the block, or where taking PERM's away leaves less
 * than nothing: the two were counted in different runs, and a wrong split is worse than none.
 */
export function otherJobsRequests(
  all: { pending: number; byMonth: readonly FiledMonth[]; perm?: { pending: number; byMonth: readonly FiledMonth[] } } | null | undefined,
): OtherJobsRequests | null {
  if (!all?.perm) return null;
  const perm = new Map(all.perm.byMonth.map((m) => [m.month, m]));
  const months = all.byMonth.map((m) => ({
    month: m.month,
    total: m.total - (perm.get(m.month)?.total ?? 0),
    pending: m.pending - (perm.get(m.month)?.pending ?? 0),
  }));
  const pending = all.pending - all.perm.pending;
  if (pending < 0 || months.some((m) => m.total < 0 || m.pending < 0 || m.pending > m.total)) return null;
  return { pending, months: chartMonths(months) };
}
