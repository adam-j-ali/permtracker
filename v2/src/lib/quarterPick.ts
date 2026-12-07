/**
 * A USCIS form's quarters for the step page's pick (the processing-times page on the one step layout, Dec 2026). USCIS
 * reports most forms only by fiscal quarter, so the quarter is the finest period the page can pick; each pick is set
 * beside the quarter before and the same quarter a year before. Pure, packed small for the browser.
 */
import { slotShort, type FormTotal } from "@/lib/uscisForms";

export interface PackedQuarter {
  /** "2026-1": the fiscal year and quarter. */
  key: string;
  label: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  completed: number | null;
  /** Waiting at the quarter's end. */
  pending: number | null;
  /** The lead line's median months to a decision, or null. */
  median: number | null;
}

const keyOf = (fy: number, quarter: number) => `${fy}-${quarter}`;
const indexOf = (key: string) => {
  const [fy, q] = key.split("-").map(Number);
  return fy! * 4 + (q! - 1);
};

/** The newest `keep` quarters a workbook holds, oldest first, with the lead line's median where it's known. */
export function packQuarters(totals: readonly FormTotal[], medians: ReadonlyMap<string, number>, keep: number): PackedQuarter[] {
  return totals
    .filter((t) => !t.slot.gap)
    .slice(-keep)
    .map((t) => {
      const key = keyOf(t.slot.fy, t.slot.quarter);
      return {
        key,
        // The page's own short form ("FY26 Q3", slotShort): eight of them fit a phone's width three to a row.
        label: slotShort(t.slot),
        received: t.received,
        approved: t.approved,
        denied: t.denied,
        completed: t.completed,
        pending: t.pending,
        median: medians.get(key) ?? null,
      };
    });
}

/** The quarter picked, the quarter just before it and the same quarter a year before, each null where not held. */
export function quarterCompare(
  quarters: readonly PackedQuarter[],
  key: string,
): { picked: PackedQuarter | null; before: PackedQuarter | null; yearAgo: PackedQuarter | null } {
  const at = new Map(quarters.map((q) => [indexOf(q.key), q]));
  const i = indexOf(key);
  return { picked: at.get(i) ?? null, before: at.get(i - 1) ?? null, yearAgo: at.get(i - 4) ?? null };
}

export interface QuarterTrend {
  text: string;
  dir: "up" | "down" | "level";
  tone: "good" | "bad" | "neutral";
}

/**
 * How a figure moved against another quarter, in words, with whether that's good (`up` says which way is good):
 * a count as a percentage, a median in months, a share in points. Nothing without both figures, or against zero.
 */
export function quarterMoved(
  now: number | null,
  then: number | null,
  thenLabel: string,
  up: "good" | "bad",
  unit: "count" | "months" | "share" = "count",
): QuarterTrend | undefined {
  if (now === null || then === null) return undefined;
  if (unit === "count" && then === 0) return undefined;
  const diff = now - then;
  const size = unit === "count" ? Math.round((Math.abs(diff) / then) * 100) : unit === "share" ? Math.round(Math.abs(diff) * 100) : Math.round(Math.abs(diff) * 10) / 10;
  if (size === 0) return { text: `the same as ${thenLabel}`, dir: "level", tone: "neutral" };
  const dir = diff > 0 ? "up" : "down";
  const tone = (dir === "up") === (up === "good") ? "good" : "bad";
  const words =
    unit === "count"
      ? `${size}% ${dir === "up" ? "more" : "fewer"}`
      : unit === "months"
        ? `${size} ${size === 1 ? "month" : "months"} ${dir === "up" ? "longer" : "shorter"}`
        : `${size} ${size === 1 ? "point" : "points"} ${dir === "up" ? "higher" : "lower"}`;
  return { text: `${words} than ${thenLabel}`, dir, tone };
}
