/**
 * One fiscal year of a group's record (scripts/build_groups.py), packed for the browser: each name is held once and a
 * year is pairs of its place and its count.
 */

import { monthIndex } from "@convex/lib/months";

export type GroupByYear = Record<
  string,
  {
    employers: { slug: string | null; name: string; n: number }[];
    occupations: { code: string; title: string; slug: string | null; n: number }[];
    states: [string, number][];
  }
>;

/** A year's busiest groups: [slug, label, certified, denied, withdrawn]. */
export type GroupYearIndex = Record<string, [string, string, number, number, number][]>;

export interface PackedGroupYears {
  employers: [string, string | null][];
  occupations: [string, string | null, string][];
  states: string[];
  /** Fiscal year to [employers, occupations, states], each a flat list of place, count. */
  years: Record<string, [number[], number[], number[]]>;
}

export function packGroupYears(byYear: GroupByYear): PackedGroupYears {
  const packed: PackedGroupYears = { employers: [], occupations: [], states: [], years: {} };
  const seen = new Map<string, number>();
  const place = <T>(key: string, list: T[], item: T): number => {
    let at = seen.get(key);
    if (at === undefined) {
      at = list.push(item) - 1;
      seen.set(key, at);
    }
    return at;
  };
  for (const [fy, y] of Object.entries(byYear)) {
    packed.years[fy] = [
      y.employers.flatMap((e) => [place(`e:${e.slug ?? e.name}`, packed.employers, [e.name, e.slug]), e.n]),
      y.occupations.flatMap((o) => [place(`o:${o.code}`, packed.occupations, [o.title, o.slug, o.code]), o.n]),
      y.states.flatMap(([state, n]) => [place(`s:${state}`, packed.states, state), n]),
    ];
  }
  return packed;
}

/** A flat place-and-count list, back as pairs. */
export function pairsOf(flat: readonly number[]): [number, number][] {
  return Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2]!, flat[i * 2 + 1]!]);
}

/** A group's decisions by month (scripts/build_groups.py): certified then denied for each month from `from`. */
export interface GroupMonths {
  from: string;
  /** The newest month any group of its kind holds. */
  to: string;
  n: number[];
}

/** Certified and denied in the months `span` covers, both ends included. */
export function sumGroupMonths(months: GroupMonths, span: { from: string; to: string }): { certified: number; denied: number } {
  const first = monthIndex(months.from);
  const lo = Math.max(0, monthIndex(span.from) - first);
  const hi = Math.min(months.n.length / 2 - 1, monthIndex(span.to) - first);
  let certified = 0;
  let denied = 0;
  for (let i = lo; i <= hi; i++) {
    certified += months.n[2 * i]!;
    denied += months.n[2 * i + 1]!;
  }
  return { certified, denied };
}
