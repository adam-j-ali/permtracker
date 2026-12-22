import { dayNumber } from "@convex/lib/time";

/** A day-by-day series as it travels in a page's data: the first day, then each point's days after it and its count. */
export interface PackedSeries {
  from: string;
  at: number[];
  values: number[];
}

export function packSeries(points: readonly { date: string; value: number }[]): PackedSeries {
  const from = points[0]?.date ?? "";
  const start = from ? dayNumber(from) : 0;
  return { from, at: points.map((p) => dayNumber(p.date) - start), values: points.map((p) => p.value) };
}
