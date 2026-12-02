/**
 * What moved between USCIS's two newest employment-based I-485 inventory releases, for one country and category, by
 * priority-date year (Dec 2 2026: a reader asked where to see that EB-2 rest of the world held about 3,000 fewer 2023 and
 * 2024 priority dates; the page showed only the newest release).
 *
 * The figures are USCIS's own. A withheld cell ("D", 1 to 10 applications) counts as 1 at the floor and 10 at the
 * ceiling, the rule `computeI485Position` uses, so a year with withheld cells reads as a range. Its change is the change
 * in the counts USCIS printed, marked as approximate: the same cell withheld in both releases has almost surely moved
 * by a few applications at most, and a range treating the two independently ("between 63 fewer and 63 more") says
 * nothing a reader can use.
 * When the earlier release's total for the line sits far below both the release before it and the newest one, the
 * change is mostly USCIS's count that month rather than cases moving (October 2026's EB-4: 43,892, then 2,379, then
 * 62,628 for the rest of the world), and the view says so instead of reading it as a real swing.
 */
import { pairKey } from "./position";

/** [year (0 for "Prior Years"), earlier count, earlier withheld cells, newest count, newest withheld cells]. */
export type I485YearPair = [year: number, prevCount: number, prevWithheld: number, count: number, withheld: number];

export interface I485ChangeTable {
  /** USCIS's as-of days for the releases held, oldest first, at most three. */
  releases: string[];
  /** Per `country|category`: each priority-date year in the two newest releases, and the line's total in each release. */
  lines: Record<string, { years: I485YearPair[]; totals: [count: number, withheld: number][] }>;
}

export interface I485ChangeRow {
  as_of: string;
  country: string;
  category: string;
  pd_year: string;
  c: number | string;
  s: number | string;
}

export type Range = [low: number, high: number];

/** A count with withheld cells as the range the source allows. */
export function rangeOf(count: number, withheld: number): Range {
  return [count + withheld, count + withheld * 10];
}

/** The rows of the newest three releases, grouped by release, country, category and priority-date year. */
export function buildI485Change(rows: readonly I485ChangeRow[]): I485ChangeTable {
  const releases = [...new Set(rows.map((r) => r.as_of))].sort().slice(-3);
  const at = new Map(releases.map((a, i) => [a, i]));
  const prevIndex = releases.length - 2;
  const nowIndex = releases.length - 1;
  const lines: I485ChangeTable["lines"] = {};
  const years = new Map<string, Map<number, I485YearPair>>();
  for (const r of rows) {
    const i = at.get(r.as_of);
    if (i === undefined || !r.country) continue;
    const key = pairKey(r.country, r.category);
    const c = Number(r.c) || 0;
    const s = Number(r.s) || 0;
    const line = (lines[key] ??= { years: [], totals: releases.map(() => [0, 0] as [number, number]) });
    const total = line.totals[i]!;
    total[0] += c;
    total[1] += s;
    if (i !== prevIndex && i !== nowIndex) continue;
    const year = r.pd_year === "prior" ? 0 : Number(r.pd_year);
    const byYear = years.get(key) ?? new Map<number, I485YearPair>();
    years.set(key, byYear);
    const pair = byYear.get(year) ?? ([year, 0, 0, 0, 0] as I485YearPair);
    byYear.set(year, pair);
    if (i === prevIndex) {
      pair[1] += c;
      pair[2] += s;
    } else {
      pair[3] += c;
      pair[4] += s;
    }
  }
  for (const [key, byYear] of years) {
    lines[key]!.years = [...byYear.values()].sort((a, b) => a[0] - b[0]);
  }
  return { releases, lines };
}

/** The change in what USCIS printed, and whether withheld cells make it approximate or leave nothing printed. */
export interface I485Moved {
  /** Newest printed count minus the earlier one. */
  counted: number;
  /** Withheld cells in either release: the change is approximate. */
  approximate: boolean;
  /** Nothing printed in either release, only withheld cells. */
  onlyWithheld: boolean;
}

export interface I485LineChange {
  prevAsOf: string;
  asOf: string;
  /** Each year either release holds anything in, earliest first ("Prior Years" as 0). */
  years: { year: number; prev: Range; now: Range; moved: I485Moved }[];
  total: { prev: Range; now: Range; moved: I485Moved };
  /** The line's total in each release held, oldest first. */
  releases: { asOf: string; total: Range }[];
  /**
   * The earlier release, when its total is under half of both the release before it and the newest one, each holding
   * at least 100: the change is then mostly USCIS's count that month. Null with fewer than three releases or nothing unusual.
   */
  oddRelease: string | null;
}

const moved = (pc: number, ps: number, c: number, s: number): I485Moved => ({
  counted: c - pc,
  approximate: ps > 0 || s > 0,
  onlyWithheld: pc === 0 && c === 0 && (ps > 0 || s > 0),
});

/** A line smaller than this in either neighbouring release swings on a few applications, so it's never called odd. */
const ODD_FLOOR = 100;

/** The change for one country and category, or null when fewer than two releases are held or the line is in neither. */
export function lineChange(table: I485ChangeTable, country: string, category: string): I485LineChange | null {
  const { releases } = table;
  const line = table.lines[pairKey(country, category)];
  if (releases.length < 2 || !line) return null;
  const years = line.years
    .map(([year, pc, ps, c, s]) => ({ year, prev: rangeOf(pc, ps), now: rangeOf(c, s), moved: moved(pc, ps, c, s) }))
    .filter((y) => y.prev[1] > 0 || y.now[1] > 0);
  const totals = line.totals.map(([c, s]) => rangeOf(c, s));
  const [pc, ps] = line.totals[line.totals.length - 2]!;
  const [nc, ns] = line.totals[line.totals.length - 1]!;
  const prev = totals[totals.length - 2]!;
  const now = totals[totals.length - 1]!;
  let oddRelease: string | null = null;
  if (totals.length === 3) {
    const before = totals[0]!;
    const bigEnough = before[0] >= ODD_FLOOR && now[0] >= ODD_FLOOR;
    if (bigEnough && prev[1] * 2 < before[0] && prev[1] * 2 < now[0]) oddRelease = releases[1]!;
  }
  return {
    prevAsOf: releases[releases.length - 2]!,
    asOf: releases[releases.length - 1]!,
    years,
    total: { prev, now, moved: moved(pc, ps, nc, ns) },
    releases: releases.map((asOf, i) => ({ asOf, total: totals[i]! })),
    oddRelease,
  };
}
