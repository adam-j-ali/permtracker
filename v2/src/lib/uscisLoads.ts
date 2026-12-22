/**
 * The three quarterly files a page draws beside the form workbook, packed for the browser: one entry a quarter, keyed
 * by the month it ends in (`YYYY-MM`), so the site's month control picks quarters.
 */
import type { NetBacklogRow, PendingDaysRow, PremiumRequestRow } from "@/lib/db/uscisQuarterly";

export interface QuarterKey {
  month: string;
  end: string;
  fy: number;
  quarter: number;
}

/** Rows grouped into quarters, in the order read (oldest first). */
function quartersOf<T extends { fy: number; quarter: number }>(rows: readonly T[], endOf: (r: T) => string): (QuarterKey & { rows: T[] })[] {
  const out: (QuarterKey & { rows: T[] })[] = [];
  for (const r of rows) {
    let q = out.at(-1);
    if (!q || q.fy !== r.fy || q.quarter !== r.quarter) {
      q = { month: endOf(r).slice(0, 7), end: endOf(r), fy: r.fy, quarter: r.quarter, rows: [] };
      out.push(q);
    }
    q.rows.push(r);
  }
  return out;
}

export interface BacklogQuarter extends QuarterKey {
  total: number | null;
  frontlog: number | null;
  /** One entry per name in `names`, in order. */
  forms: (number | null)[];
}

export interface BacklogSeries {
  /** [form, title] of every line any quarter held. */
  names: [string, string][];
  quarters: BacklogQuarter[];
}

export function packBacklog(rows: readonly NetBacklogRow[]): BacklogSeries {
  const names: [string, string][] = [];
  const at = new Map<string, number>();
  for (const r of rows) {
    if (r.measure !== "net_backlog" || r.form === "TOTAL") continue;
    const key = `${r.form}|${r.title}`;
    if (!at.has(key)) at.set(key, names.push([r.form, r.title]) - 1);
  }
  const quarters = quartersOf(rows, (r) => r.asOf).map(({ rows: list, ...key }): BacklogQuarter => {
    const forms: (number | null)[] = names.map(() => null);
    let total: number | null = null;
    let frontlog: number | null = null;
    for (const r of list) {
      if (r.measure === "frontlog") frontlog = r.value;
      else if (r.form === "TOTAL") total = r.value;
      else forms[at.get(`${r.form}|${r.title}`)!] = r.value;
    }
    return { ...key, total, frontlog, forms };
  });
  return { names, quarters };
}

export interface PremiumQuarter extends QuarterKey {
  concurrent: number;
  upgrade: number;
  total: number;
  /** [form, total], USCIS's total left out. */
  forms: [string, number][];
}

export function packPremium(rows: readonly PremiumRequestRow[]): PremiumQuarter[] {
  return quartersOf(rows, (r) => r.quarterEnd).flatMap(({ rows: list, ...key }) => {
    const all = list.find((r) => r.form === "ALL");
    if (!all) return [];
    return [{ ...key, concurrent: all.concurrent, upgrade: all.upgrade, total: all.total, forms: list.filter((r) => r.form !== "ALL").map((r): [string, number] => [r.form, r.total]) }];
  });
}

export const PENDING_SERIES = [
  { key: "initial-all", filing: "initial", scope: "all", label: "First cards, every category" },
  { key: "initial-c8", filing: "initial", scope: "c8", label: "First cards, pending asylum (c)(8)" },
  { key: "renewal-all", filing: "renewal", scope: "all", label: "Renewals, every category" },
  { key: "renewal-c8", filing: "renewal", scope: "c8", label: "Renewals, pending asylum (c)(8)" },
] as const;

/** Where a wait counts as long: every file, old ranges and new, ends one of its ranges before this day. */
export const LONG_WAIT_DAYS = 180;

export interface PendingQuarter extends QuarterKey {
  /** By PENDING_SERIES key: the ranges as printed, [label, days_min, count]. */
  series: Record<string, [string, number, number][]>;
}

export function packPendingDays(rows: readonly PendingDaysRow[]): PendingQuarter[] {
  return quartersOf(rows, (r) => r.asOf).map(({ rows: list, ...key }) => ({
    ...key,
    series: Object.fromEntries(
      PENDING_SERIES.map((s) => [s.key, list.filter((r) => r.filing === s.filing && r.scope === s.scope).map((r): [string, number, number] => [r.bucket, r.daysMin, r.count])]),
    ),
  }));
}

/** Waiting in all, and waiting LONG_WAIT_DAYS or longer. */
export function pendingTotals(ranges: readonly [string, number, number][]): { all: number; long: number } {
  return {
    all: ranges.reduce((a, [, , n]) => a + n, 0),
    long: ranges.reduce((a, [, min, n]) => a + (min >= LONG_WAIT_DAYS ? n : 0), 0),
  };
}
