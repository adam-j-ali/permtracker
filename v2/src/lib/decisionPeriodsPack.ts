/**
 * The decisions chart's periods as they travel to the browser: each period a short list instead of an object naming
 * every field, so three pages don't send the same names a hundred times over. `unpackViews` gives back exactly what
 * `decisionViews` (decisionPeriods.ts) made.
 */
import { PERIOD_UNITS, type DecisionViews, type PeriodAgainst, type PeriodCount, type PeriodUnit } from "@/lib/decisionPeriods";

const SOURCES = ["file", "checks", "both"] as const;

/** total, certified, denied, withdrawn, workdays, source, then the first and last day counted: 0 where they're the period's own. */
type PackedCount = [number, number, number, number, number, number, string | 0, string | 0];

type PackedPeriod = [
  key: string,
  start: string | 0,
  end: string | 0,
  toDate: 0 | 1,
  now: PackedCount | 0,
  then: PackedCount | 0,
  missingWorkdays: number,
  gap: PeriodAgainst["gap"],
  afterShutdown: 0 | 1,
  pct: number | null,
];

export type PackedViews = Omit<DecisionViews, "periods"> & { packed: Record<PeriodUnit, PackedPeriod[]> };

/** A day said once: 0 stands for the day it repeats. */
const unless = (day: string, same: string): string | 0 => (day === same ? 0 : day);

function packCount(c: PeriodCount | null, start: string, end: string): PackedCount | 0 {
  if (!c) return 0;
  return [c.total, c.certified, c.denied, c.withdrawn, c.workdays, SOURCES.indexOf(c.source), unless(c.from, start), unless(c.to, end)];
}

function unpackCount(c: PackedCount | 0, start: string, end: string): PeriodCount | null {
  if (!c) return null;
  const [total, certified, denied, withdrawn, workdays, source, from, to] = c;
  return { total, certified, denied, withdrawn, workdays, source: SOURCES[source]!, from: from || start, to: to || end };
}

export function packViews({ periods, ...rest }: DecisionViews): PackedViews {
  const packed = Object.fromEntries(
    PERIOD_UNITS.map((u) => [
      u,
      periods[u].map((p): PackedPeriod => [
        p.key,
        unless(p.start, p.key),
        unless(p.end, p.start),
        p.toDate ? 1 : 0,
        packCount(p.now, p.start, p.end),
        packCount(p.then, p.start, p.end),
        p.missingWorkdays,
        p.gap,
        p.afterShutdown ? 1 : 0,
        p.pct,
      ]),
    ]),
  ) as Record<PeriodUnit, PackedPeriod[]>;
  return { ...rest, packed };
}

export function unpackViews({ packed, ...rest }: PackedViews): DecisionViews {
  const periods = Object.fromEntries(
    PERIOD_UNITS.map((unit) => [
      unit,
      packed[unit].map(([key, s, e, toDate, now, then, missingWorkdays, gap, afterShutdown, pct]): PeriodAgainst => {
        const start = s || key;
        const end = e || start;
        return {
          unit,
          key,
          start,
          end,
          toDate: toDate === 1,
          now: unpackCount(now, start, end),
          then: unpackCount(then, start, end),
          missingWorkdays,
          gap,
          afterShutdown: afterShutdown === 1,
          pct,
        };
      }),
    ]),
  ) as Record<PeriodUnit, PeriodAgainst[]>;
  return { ...rest, periods };
}
