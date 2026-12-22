"use client";

import { useMonthFrame } from "@/components/data/MonthFrame";
import type { QuarterKey } from "@/lib/uscisLoads";

/** The quarters the reader's months cover, by the month each quarter ends in; every one held until a pick. */
export function useQuarterPick<Q extends QuarterKey>(quarters: readonly Q[]) {
  const first = quarters[0]!.month;
  const newest = quarters[quarters.length - 1]!.month;
  const { pick, span, set } = useMonthFrame(first, newest);
  const picked = span ? quarters.filter((q) => q.month >= span.from && q.month <= span.to) : [...quarters];
  return { first, newest, pick, set, picked };
}
