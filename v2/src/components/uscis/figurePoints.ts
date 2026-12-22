/** A fiscal quarter's end month and its words: FY2026 Q1 is October to December 2025, ending "2025-12". */
import type { UscisFigure } from "@/lib/uscisFigures";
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

/** A count inside an answer sentence: never a zero for one USCIS withheld. */
export function countWords(f: Pick<UscisFigure, "value" | "withheld">): string {
  return f.value === null ? "a count it withheld" : f.value.toLocaleString("en-US");
}
