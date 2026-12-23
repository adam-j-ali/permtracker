/**
 * The small pictures a list page's summary figures carry, worked out from the
 * summary the page already loads. One rule for every list, so the same figure
 * is drawn the same way on each of them.
 */
import type { FigureTrend } from "@/components/data/FigureRow";
import type { SplitPart } from "@/components/data/FigureVisual";
import { formatInt } from "@/lib/format";
import { formatMonth } from "@/lib/dolFormat";

interface Counted {
  total: number;
  pending: number;
  decided: number;
}

/** Waiting against decided, of everything DOL's service holds: the split bar under "Waiting at DOL now". */
export function waitingSplit(
  summary: Counted | null | undefined,
  nouns: string,
): { parts: SplitPart[]; label: string } | undefined {
  if (!summary || summary.total <= 0) return undefined;
  return {
    parts: [
      { value: summary.decided, tone: "good" },
      { value: summary.pending, tone: "wait" },
    ],
    label: `${formatInt(summary.pending)} of ${formatInt(summary.total)} ${nouns} are still waiting, and ${formatInt(summary.decided)} are decided.`,
  };
}

/**
 * The last complete month's filings, with the twelve complete months up to it
 * as a spark line and the change on the month before as the chip. The month
 * in progress is left out: a part-month always reads as a fall.
 *
 * `against: "last-year"` sets the month against the same month a year earlier
 * instead, for a record that follows the seasons (H-2A, H-2B and CW-1 filings
 * swing tenfold between January and May); no chip when that month isn't held.
 */
export function filedLastMonth(
  byMonth: readonly { month: string; total: number }[] | null | undefined,
  today: string,
  against: "previous" | "last-year" = "previous",
): { label: string; value: string; kind: "measured"; spark: number[]; sparkTips: string[]; trend?: FigureTrend } | undefined {
  if (!byMonth) return undefined;
  const thisMonth = today.slice(0, 7);
  const all = byMonth
    .filter((m) => /^\d{4}-\d{2}$/.test(m.month) && m.month < thisMonth)
    .sort((a, b) => a.month.localeCompare(b.month));
  const done = all.slice(-12);
  const last = done[done.length - 1];
  if (!last) return undefined;
  const yearBefore = `${Number(last.month.slice(0, 4)) - 1}${last.month.slice(4)}`;
  const before = against === "last-year" ? all.find((m) => m.month === yearBefore) : done[done.length - 2];
  const name = formatMonth(last.month) ?? last.month;
  let trend: FigureTrend | undefined;
  if (before && before.total > 0) {
    const pct = Math.round(((last.total - before.total) / before.total) * 100);
    const prior = against === "last-year" ? (formatMonth(before.month) ?? before.month) : (formatMonth(before.month) ?? before.month).split(" ")[0];
    trend =
      Math.abs(pct) < 1
        ? { text: `Level with ${prior}`, dir: "level", tone: "neutral" }
        : { text: `${Math.abs(pct)}% ${pct > 0 ? "more" : "fewer"} than ${prior}`, dir: pct > 0 ? "up" : "down", tone: "info" };
  }
  // Our own count of filings in DOL's case-status service, month by month.
  return { label: `Filed in ${name}`, value: formatInt(last.total), kind: "measured", spark: done.map((m) => m.total), sparkTips: done.map((m) => `${formatMonth(m.month) ?? m.month}\n${formatInt(m.total)} filed`), ...(trend ? { trend } : {}) };
}
