/** A fiscal quarter's end month and its words: FY2026 Q1 is October to December 2025, ending "2025-12". */
import type { FigureCell } from "@/components/uscis/UscisFigureChart";
import { figureText, type UscisFigure } from "@/lib/uscisFigures";
import { monthYear } from "@convex/lib/months";

const QUARTER = /^(\d{4})Q([1-4])$/;
const ENDS = ["12", "03", "06", "09"] as const;
const STARTS = ["October", "January", "April", "July"] as const;

export function quarterPoint(period: string): { month: string; label: string } | null {
  const m = QUARTER.exec(period);
  if (!m) return null;
  const q = Number(m[2]);
  const month = `${q === 1 ? Number(m[1]) - 1 : Number(m[1])}-${ENDS[q - 1]!}`;
  const end = monthYear(month);
  return end ? { month, label: `${STARTS[q - 1]!} to ${end}` } : null;
}

/**
 * A figure as the chart takes it. A withheld count has no value to draw and is never a zero. Petitions received that
 * USCIS has printed only once (`early`) are drawn hatched, with their caution in words.
 */
export function cell(f: UscisFigure): FigureCell {
  if (f.kind !== "counted") return { value: null, text: figureText(f) };
  return f.early ? { value: f.value, text: `${figureText(f)} (may rise: USCIS often prints this too low at first)`, early: true } : { value: f.value, text: figureText(f) };
}

/** A count inside an answer sentence: never a zero for one USCIS withheld. */
export function countWords(f: UscisFigure): string {
  return f.kind === "counted" ? figureText(f) : "a count it withheld";
}

/** A bar row for one figure: a withheld one draws no bar and says so. */
export function barRow(key: string, label: string, f: UscisFigure) {
  return { key, label, value: f.kind === "counted" ? f.value : null, text: figureText(f), nullText: figureText(f) };
}

/** Largest first, withheld last. */
export const byCount = (a: UscisFigure, b: UscisFigure) => (b.kind === "counted" ? b.value : -1) - (a.kind === "counted" ? a.value : -1);
