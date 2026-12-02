/**
 * The USCIS board's receipt months (/uscis-receipt-blocks#receipt-months, U1 stage 4), on the browser's side: each
 * form's online cases by the month (or quarter) USCIS received them, how they stand now, set against the period before
 * or a year earlier, and a month opened in place to its receipt blocks.
 *
 * OWNS: turning the packed months and blocks the page sends (src/lib/uscisBoard.ts packs them from the sample's
 * documents) into the shared board bars. Periods, their names, the comparisons and the rule for a month the record
 * runs short in are the wage request board's (src/lib/pwdBoardMonths.ts pwdFiledBars), so every board compares a
 * period alike. The page sends a few numbers a month and the browser builds the bars, because a client component's
 * props are page weight (the page sat at 1.36 MB of its 1.5 MB on Dec 2 2026).
 *
 * WHAT IS COUNTED. Only months the sample checked number by number, so each bar is a count of every online case of the
 * form received that month, never an estimate. A month after the first such month that the sample only drew from is
 * a gap with no comparison; its shares, with their margins, are in the month table below the bars.
 */

import type { BoardBar, BoardGrain } from "@/lib/boardMonths";
import { pwdFiledBars } from "@/lib/pwdBoardMonths";
import { periodOf } from "@/lib/search/periods";

/** One receipt month of one form, counted in full: [month "YYYY-MM", approved, denied or closed, withdrawn, open]. */
export type PackedMonth = readonly [month: string, approved: number, closed: number, withdrawn: number, open: number];

export interface PackedForm {
  form: string;
  /** The form as people say it, "I-485, green card". */
  name: string;
  /** The receipt month USCIS has reached for the form (the reached rule, src/lib/uscisSample.ts monthReached). */
  front: string | null;
  /** Each month counted in full, oldest first, from the first one. */
  months: readonly PackedMonth[];
  /** Months after the first counted one that the sample only drew from ("YYYY-MM"). */
  sampled: readonly string[];
  /** A month's own page, "{month}" standing for "2026-03"; null when the form has none. */
  monthHref: string | null;
  /** What one month of the form mixes, when its cases come in kinds the status page doesn't tell apart. */
  mix: string | null;
}

/** The grains the receipt months offer: a fiscal year would hold one whole year and nothing to set it against. */
export const RECEIPT_GRAINS = ["month", "quarter"] as const satisfies readonly BoardGrain[];

const monthStart = (m: string) => `${m}-01`;

/**
 * The bars for one form at one grain: each period's cases received, approved, denied or closed, withdrawn and still
 * open, the period USCIS has reached marked, each month linking to its own page. `today` is the Eastern day.
 */
export function receiptMonthBars(f: PackedForm, grain: BoardGrain, today: string): BoardBar[] {
  const first = f.months[0]?.[0];
  if (!first) return [];
  const filed = f.months.map(([month, a, c, w, o]) => ({ month, total: a + c + w + o, pending: o }));
  const bars = pwdFiledBars(filed, grain, f.front, today, {
    wholeFrom: first,
    ...(f.sampled.length ? { notCounted: { months: new Set(f.sampled) } } : {}),
  });
  // A month with none of the form has no page of its own.
  const held = new Set(f.months.filter(([, a, c, w, o]) => a + c + w + o > 0).map(([m]) => m));
  return bars.map((b) => {
    if (b.gap) return b;
    const end = periodOf(b.key, grain).end;
    let certified = 0;
    let denied = 0;
    let withdrawn = 0;
    for (const [m, a, c, w] of f.months) {
      if (monthStart(m) < b.key || monthStart(m) > end) continue;
      certified += a;
      denied += c;
      withdrawn += w;
    }
    const month = b.key.slice(0, 7);
    return {
      ...b,
      certified,
      denied,
      withdrawn,
      href: grain === "month" && f.monthHref && held.has(month) ? f.monthHref.replace("{month}", month) : null,
    };
  });
}

/** The months a reader can open in place for a form: its newest `n` months with cases, and the reached one if older. */
export function openedMonths(f: PackedForm, n = 12): string[] {
  const counted = f.months.filter(([, a, c, w, o]) => a + c + w + o > 0).map(([m]) => m);
  return counted.filter((m, i) => i >= counted.length - n || m === f.front);
}

/** A receipt month's blocks, packed: each form's cases in each block, by part. */
export interface PackedBlocks {
  /** Every block the months' cases fell in, in block order. */
  blocks: readonly string[];
  /** Each month's blocks, as indexes into `blocks`. */
  months: Readonly<Record<string, readonly number[]>>;
  /**
   * Each form's cases per block, aligned with `blocks`: [approved, denied or closed, withdrawn, open] for a block the
   * sample checked number by number, or null for one it only drew from.
   */
  byForm: Readonly<Record<string, readonly (readonly [number, number, number, number] | null)[]>>;
}

export interface MonthBlock {
  block: string;
  /** The form's cases in the block by part; null when the sample only drew from the block. */
  parts: { approved: number; closed: number; withdrawn: number; open: number } | null;
  total: number;
}

/** The blocks a month's cases of `form` fell in, in block order, each with the form's cases there. */
export function monthBlocks(p: PackedBlocks, form: string, month: string): MonthBlock[] {
  const counts = p.byForm[form] ?? [];
  return (p.months[month] ?? []).flatMap((i): MonthBlock[] => {
    const block = p.blocks[i];
    if (!block) return [];
    const c = counts[i];
    if (!c) return [{ block, parts: null, total: 0 }];
    const [approved, closed, withdrawn, open] = c;
    return [{ block, parts: { approved, closed, withdrawn, open }, total: approved + closed + withdrawn + open }];
  });
}

/**
 * One row of the month table, packed: [month, cases, approved, denied or closed, still waiting] for a month counted in
 * full, with the approved share's 95% range after them, [..., low, high], for a month the sample drew from.
 */
export type PackedLine =
  | readonly [month: string, counted: number, approved: number, closed: number, waiting: number]
  | readonly [month: string, counted: number, approved: number, closed: number, waiting: number, low: number, high: number];

/** A packed row as the table reads it. */
export function unpackLine(l: PackedLine): MonthLine {
  const [month, counted, approved, closed, waiting] = l;
  const full = l.length === 5;
  return { month, counted, approved, closed, waiting, low: full ? approved : l[5], high: full ? approved : l[6], full };
}

/** One row of the month table: a receipt month's shares, approved with its 95% range, and whether it was counted whole. */
export interface MonthLine {
  month: string;
  counted: number;
  /** Shares of the month's cases: approved (with its 95% range), denied, closed or withdrawn, still waiting. */
  approved: number;
  low: number;
  high: number;
  closed: number;
  waiting: number;
  /** Every number in the month was checked: the shares are a count, with no range. */
  full?: boolean;
}
