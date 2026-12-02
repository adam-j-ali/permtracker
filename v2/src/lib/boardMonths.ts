/**
 * The PERM board's period bars (/perm-queue, U1 stage 4): PERM cases by the period they were FILED in (how those
 * cases stand now) or the period they were DECIDED in (what DOL decided then), by month, quarter or federal fiscal
 * year, each against the period before and the same period a year earlier.
 *
 * OWNS: folding the census's filing months and the daily decisions into those periods, and the two comparisons.
 * Periods, their names and the comparison rules are the shared ones (src/lib/search/periods.ts and compare.ts), so the
 * board and the master search name and compare a period the same way. Everything is computed on the server and the
 * client only switches between the results, so the page carries a few hundred numbers, never the daily record.
 *
 * WHAT IS COMPARED. A decided period is compared by its decisions; one still in progress is compared with the same
 * number of days of the other period (comparisonFor's to-date rule), never a part against a whole. A filed period is
 * compared by how many cases were filed in it; the share decided isn't compared, because two filing months at two
 * different ages aren't alike. A period the record doesn't reach has no comparison, never a zero.
 */

import type { ActivityDay } from "@/lib/activityStats";
import type { BacklogMonth } from "@/lib/backlogMonths";
import { PERM_BUCKETS } from "@/lib/dailyUpdate";
import { comparisonFor, type Preset } from "@/lib/search/compare";
import { isCurrent, periodLabel, periodOf, shiftPeriod, type Period } from "@/lib/search/periods";
import { dayFromNumber, dayNumber } from "@/lib/time";

export const BOARD_LENSES = ["filed", "decided"] as const;
export type BoardLens = (typeof BOARD_LENSES)[number];
export const BOARD_GRAINS = ["month", "quarter", "fy"] as const;
export type BoardGrain = (typeof BOARD_GRAINS)[number];

/** How many periods each grain shows, newest last. */
export const BOARD_SPANS: Readonly<Record<BoardGrain, number>> = { month: 24, quarter: 12, fy: 8 };

export interface BarCompare {
  /** The other period in words, "Oct 2026", or "Oct 1 to 15, 2026" when cut to the same length. */
  label: string;
  total: number;
}

export interface BoardBar {
  /** The period's first day. */
  key: string;
  /** "Nov 2026", "Oct to Dec 2026", "FY2027". */
  label: string;
  certified: number;
  denied: number;
  withdrawn: number;
  /**
   * Decided, every outcome together: the three above for PERM, and the whole count where the record has no split
   * (the wage request board's filing months, from DOL's case-status service).
   */
  decided: number;
  /** Still waiting (the filed lens only). */
  waiting: number;
  /** Filed in the period (filed lens) or decided in it (decided lens). */
  total: number;
  /** The period is still running: still taking filings, or DOL is still deciding in it. */
  current: boolean;
  /** The filed period holding the month DOL is deciding. */
  front: boolean;
  /** The month's own page, for a filed month. */
  href: string | null;
  /** The period this one is set against in each comparison; null when the record doesn't reach it. */
  previous: BarCompare | null;
  lastYear: BarCompare | null;
  /** The decided days this bar counts run to here (the last whole day), for a period still running. */
  through: string | null;
  /** No record counts any of the period: drawn as an empty frame, never as a zero. */
  gap?: boolean;
  /** Months inside the period the record doesn't count ("Oct 2025"), so its total runs short of them. */
  uncounted?: readonly string[];
}

export const COMPARE_PRESETS = ["previous", "last-year"] as const satisfies readonly Preset[];
export type BoardCompare = (typeof COMPARE_PRESETS)[number];

type Outcome = "certified" | "denied" | "withdrawn";

/** A filing month's decided cases by outcome, from its census statuses (the daily page's own buckets). */
function outcomesOf(m: BacklogMonth): Record<Outcome, number> {
  const out = { certified: 0, denied: 0, withdrawn: 0 };
  for (const s of m.statuses) {
    const bucket = s.isFinal ? PERM_BUCKETS[s.status.toUpperCase()] : undefined;
    if (bucket) out[bucket] += s.count;
  }
  return out;
}

const firstOfMonth = (ym: string) => `${ym}-01`;

/** The newest `span` periods of `grain` up to the one holding `newest`, oldest first, none before `oldest`. */
function window(oldest: string, newest: string, grain: BoardGrain): Period[] {
  const out: Period[] = [];
  let p = periodOf(newest, grain);
  for (let i = 0; i < BOARD_SPANS[grain] && p.end >= oldest; i++, p = shiftPeriod(p, -1)) out.unshift(p);
  return out;
}

/**
 * Filed lens: each period's filings and how they stand now, from the census's filing months.
 * `frontMonth` is the month DOL is deciding ("YYYY-MM"); `today` the Eastern day.
 */
export function filedBars(months: readonly BacklogMonth[], grain: BoardGrain, frontMonth: string | null, today: string): BoardBar[] {
  const real = months.filter((m) => /^\d{4}-\d{2}$/.test(m.month) && m.total > 0).sort((a, b) => a.month.localeCompare(b.month));
  if (real.length === 0) return [];
  const byPeriod = (p: Period) => real.filter((m) => firstOfMonth(m.month) >= p.start && firstOfMonth(m.month) <= p.end);
  const oldest = firstOfMonth(real[0]!.month);
  const covered = (p: Period) => p.start >= oldest;
  const filedIn = (p: Period) => byPeriod(p).reduce((n, m) => n + m.total, 0);
  const compare = (p: Period): BarCompare | null => (covered(p) ? { label: periodLabel(p), total: filedIn(p) } : null);

  return window(oldest, firstOfMonth(real.at(-1)!.month), grain).map((p) => {
    const inside = byPeriod(p);
    const sums = { certified: 0, denied: 0, withdrawn: 0, waiting: 0, total: 0 };
    for (const m of inside) {
      const o = outcomesOf(m);
      sums.certified += o.certified;
      sums.denied += o.denied;
      sums.withdrawn += o.withdrawn;
      sums.waiting += m.pending;
      sums.total += m.total;
    }
    const current = isCurrent(p, today);
    const front = frontMonth !== null && firstOfMonth(frontMonth) >= p.start && firstOfMonth(frontMonth) <= p.end;
    return {
      key: p.start,
      label: periodLabel(p),
      ...sums,
      decided: sums.certified + sums.denied + sums.withdrawn,
      current,
      front,
      href: grain === "month" ? `/perm-queue/${p.start.slice(0, 7)}` : null,
      // A period still taking filings has no whole count to set against another.
      previous: current ? null : compare(shiftPeriod(p, -1)),
      lastYear: current ? null : compare(shiftPeriod(p, grain === "month" ? -12 : grain === "quarter" ? -4 : -1)),
      through: null,
    };
  });
}

/**
 * One series of decision days from both records: DOL's published file for every day it holds (its first row to its
 * last, a missing day inside it a real zero), our own daily check for the days after. The decisions chart's own rule
 * (src/lib/decisionPeriods.ts).
 */
export function mergeDays(fileDays: readonly ActivityDay[], checkDays: readonly ActivityDay[]): ActivityDay[] {
  const file = [...fileDays].sort((a, b) => a.date.localeCompare(b.date));
  const filled: ActivityDay[] = [];
  if (file.length) {
    const have = new Map(file.map((d) => [d.date, d]));
    for (let n = dayNumber(file[0]!.date); n <= dayNumber(file.at(-1)!.date); n++) {
      const date = dayFromNumber(n);
      filled.push(have.get(date) ?? { date, total: 0, certified: 0, denied: 0, withdrawn: 0 });
    }
  }
  const fileEnd = file.at(-1)?.date ?? "";
  const checks = [...checkDays].filter((d) => d.date > fileEnd).sort((a, b) => a.date.localeCompare(b.date));
  return [...filled, ...checks];
}

/**
 * Decided lens: each period's decisions by outcome, from the merged days through `through` (the last whole day).
 * A day neither record holds is left out, and a comparison that would need one is dropped.
 */
export function decidedBars(days: readonly ActivityDay[], grain: BoardGrain, through: string): BoardBar[] {
  const kept = days.filter((d) => d.date <= through);
  if (kept.length === 0) return [];
  const byDay = new Map(kept.map((d) => [d.date, d]));
  const first = kept[0]!.date;
  // A range the record holds every day of, summed; null when any day is missing.
  const sum = (start: string, end: string) => {
    if (start < first || end > through) return null;
    const out = { certified: 0, denied: 0, withdrawn: 0, total: 0 };
    for (let n = dayNumber(start); n <= dayNumber(end); n++) {
      const d = byDay.get(dayFromNumber(n));
      if (!d) return null;
      out.certified += d.certified;
      out.denied += d.denied;
      out.withdrawn += d.withdrawn;
      out.total += d.certified + d.denied + d.withdrawn;
    }
    return out;
  };
  const against = (preset: BoardCompare, p: Period): BarCompare | null => {
    // A period that ended by `through` is whole: read it the day after its end, so it's compared whole.
    const asOf = p.end <= through ? dayFromNumber(dayNumber(p.end) + 1) : through;
    const c = comparisonFor(preset, p, asOf);
    const s = sum(c.against.start, c.against.end);
    return s ? { label: periodLabel(c.against), total: s.total } : null;
  };

  return window(first, through, grain).flatMap((p) => {
    const end = p.end < through ? p.end : through;
    const start = p.start > first ? p.start : first;
    let s = { certified: 0, denied: 0, withdrawn: 0, total: 0 };
    for (let n = dayNumber(start); n <= dayNumber(end); n++) {
      const d = byDay.get(dayFromNumber(n));
      if (!d) continue;
      s = { certified: s.certified + d.certified, denied: s.denied + d.denied, withdrawn: s.withdrawn + d.withdrawn, total: s.total + d.certified + d.denied + d.withdrawn };
    }
    const current = isCurrent(p, through) && p.end > through;
    const whole = p.start >= first;
    return [
      {
        key: p.start,
        label: periodLabel(p),
        ...s,
        decided: s.total,
        waiting: 0,
        current,
        front: false,
        href: null,
        previous: whole ? against("previous", p) : null,
        lastYear: whole ? against("last-year", p) : null,
        through: current ? through : null,
      },
    ];
  });
}

/** The change from `before` to `now` as a reader sees it: "+12%", "-5%", "the same", or "+40" when before was 0. */
export function changeText(now: number, before: number): string {
  if (now === before) return "the same";
  if (before === 0) return `+${now.toLocaleString("en-US")}`;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return now > before ? "up under 1%" : "down under 1%";
  return `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`;
}
