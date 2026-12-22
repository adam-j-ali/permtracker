/**
 * The map's counts by decision month (perm_docs 'state_months', written by db_migrate_public.py), packed for the
 * browser and added up over the months a reader picks. Counts add across months; medians don't, so a picked view
 * keeps each state's medians from the usual view, which the page labels with the months it covers.
 */
import { monthFromIndex, monthIndex } from "@convex/lib/months";

/** The stored document: outcomes per state per month, `[certified, denied, withdrawn]`, and the usual view's months. */
export interface StateMonthsDoc {
  usual: { from: string; to: string };
  states: Record<string, Record<string, [number, number, number]>>;
}

/** The same, packed: three numbers a month from `first` to `newest` for each state. */
export interface StateMonths {
  first: string;
  newest: string;
  usual: { from: string; to: string };
  states: Record<string, number[]>;
}

export function packStateMonths(doc: StateMonthsDoc | null): StateMonths | null {
  const held = Object.values(doc?.states ?? {}).flatMap((byMonth) => Object.keys(byMonth));
  if (!doc || held.length === 0) return null;
  const sorted = held.sort();
  const first = sorted[0]!;
  const newest = sorted[sorted.length - 1]!;
  const months = Array.from({ length: monthIndex(newest) - monthIndex(first) + 1 }, (_, i) => monthFromIndex(monthIndex(first) + i));
  const states = Object.fromEntries(
    Object.entries(doc.states).map(([state, byMonth]) => [state, months.flatMap((m) => byMonth[m] ?? [0, 0, 0])]),
  );
  return { first, newest, usual: doc.usual, states };
}

/** Each of the usual view's states with its counts over `from` to `to`; its medians and their population stay usual. */
export function statesOverMonths<T extends { state: string; total: number; certified: number; denied: number; withdrawn: number }>(
  usual: readonly T[],
  held: StateMonths,
  { from, to }: { from: string; to: string },
): (T & { usualTotal: number })[] {
  const start = monthIndex(from) - monthIndex(held.first);
  const end = monthIndex(to) - monthIndex(held.first);
  return usual.map((s) => {
    const counts = held.states[s.state] ?? [];
    const sum = [0, 0, 0];
    for (let i = start; i <= end; i++) {
      for (let k = 0; k < 3; k++) sum[k]! += counts[i * 3 + k] ?? 0;
    }
    const [certified, denied, withdrawn] = sum as [number, number, number];
    return { ...s, total: certified + denied + withdrawn, certified, denied, withdrawn, usualTotal: s.total };
  });
}
