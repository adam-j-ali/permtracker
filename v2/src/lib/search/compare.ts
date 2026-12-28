/**
 * Comparisons for every board and the search (U1, Dec 2026): the presets one tap away, each a pair of periods named
 * in words, and the change between two figures.
 *
 * OWNS: which two periods a preset compares, and the rule that a period still in progress is compared to the same
 * point in the other period, never a part month against a whole one. Custom comparisons (any periods or groups side by
 * side) are lists of periods and filters the engine runs as they are; they need nothing here.
 */

import { dayFromNumber, dayNumber } from "@/lib/time";
import { isCurrent, periodLabel, periodOf, sameTimeLastYear, shiftPeriod, type Period } from "./periods";

export const PRESETS = ["previous", "last-year", "last-30", "fy-to-date", "cohort"] as const;
export type Preset = (typeof PRESETS)[number];

/** The comparisons dates printed by month take: the last 30 days would cut inside one. */
export const MONTH_PRESETS: readonly Preset[] = PRESETS.filter((p) => p !== "last-30");

export interface Comparison {
  preset: Preset;
  base: Period;
  against: Period;
  /** True when the base is still in progress and both periods were cut to the same point. */
  toDate: boolean;
  /** For a cohort: how many days after each period began both are seen, and the day each is read as of. */
  ageDays?: number;
  baseAsOf?: string;
  againstAsOf?: string;
  label: string;
}

const GRAIN_WORD: Record<Period["grain"], string> = {
  day: "day",
  week: "week",
  month: "month",
  quarter: "quarter",
  fy: "fiscal year",
  year: "year",
  range: "period",
};

const addDays = (day: string, n: number) => dayFromNumber(dayNumber(day) + n);
const minDay = (a: string, b: string) => (a < b ? a : b);
const range = (start: string, end: string): Period => ({ grain: "range", start, end });

/** `against` cut to as many days as `base` has run, never past its own end. */
function sameLength(base: Period, against: Period): Period {
  const ran = dayNumber(base.end) - dayNumber(base.start);
  return range(against.start, minDay(addDays(against.start, ran), against.end));
}

/**
 * The two periods `preset` compares for `focus`, read on `today` (the Eastern day, or the last complete day when the
 * caller wants whole days only). Throws when the focus hasn't started.
 */
export function comparisonFor(preset: Preset, focus: Period, today: string): Comparison {
  if (focus.start > today) throw new Error(`${periodLabel(focus)} hasn't started on ${today}`);
  const through = minDay(focus.end, today);
  const named = (c: Omit<Comparison, "label">, label?: string): Comparison => ({
    ...c,
    label: label ?? `${periodLabel(c.base)} vs ${periodLabel(c.against)}`,
  });

  switch (preset) {
    case "previous":
    case "last-year": {
      const before = preset === "previous" ? shiftPeriod(focus, -1) : sameTimeLastYear(focus);
      if (!isCurrent(focus, today)) return named({ preset, base: focus, against: before, toDate: false });
      const base = range(focus.start, today);
      return named({ preset, base, against: sameLength(base, before), toDate: true });
    }
    case "last-30": {
      const base = range(addDays(through, -29), through);
      return named({ preset, base, against: shiftPeriod(base, -1), toDate: false });
    }
    case "fy-to-date": {
      const fy = periodOf(through, "fy");
      const base = range(fy.start, through);
      const lastFy = shiftPeriod(fy, -1);
      return named({ preset, base, against: sameLength(base, lastFy), toDate: true });
    }
    case "cohort": {
      const before = shiftPeriod(focus, -1);
      const ageDays = dayNumber(today) - dayNumber(focus.start);
      const againstAsOf = addDays(before.start, ageDays);
      return named(
        { preset, base: focus, against: before, toDate: false, ageDays, baseAsOf: today, againstAsOf },
        `${periodLabel(focus)} vs ${periodLabel(before)}, each ${ageDays} days after the ${GRAIN_WORD[focus.grain]} began`,
      );
    }
  }
}

export interface Change {
  delta: number;
  /** The change as a percent of the earlier figure; null when the earlier figure is 0. */
  pct: number | null;
  direction: "up" | "down" | "same";
}

/** How `now` differs from `before`. */
export function change(now: number, before: number): Change {
  const delta = now - before;
  return {
    delta,
    pct: before === 0 ? null : (delta / before) * 100,
    direction: delta > 0 ? "up" : delta < 0 ? "down" : "same",
  };
}
