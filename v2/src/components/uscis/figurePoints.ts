/** A fiscal quarter's end month and its words: FY2026 Q1 is October to December 2025, ending "2025-12". */
import type { FigureTrend } from "@/components/data/FigureRow";
import type { FigureCell, FigurePoint } from "@/components/uscis/UscisFigureChart";
import { formatWholeShare } from "@/lib/format";
import { figureText, type UscisFigure } from "@/lib/uscisFigures";
import { approvedShareOfDecisions } from "@convex/lib/approval";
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
 * USCIS has printed only once (`early`) are drawn hatched and marked, and the chart says the caution once under its table.
 */
export function cell(f: UscisFigure): FigureCell {
  if (f.kind !== "counted") return { value: null, text: figureText(f) };
  return f.early ? { value: f.value, text: `${figureText(f)} (may rise)`, early: true } : { value: f.value, text: figureText(f) };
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

/** Approved of those USCIS decided (its report's "approved" and "denied"), 0 to 1: null when either count is withheld. */
export function shareApproved(p: Pick<FigurePoint, "cells"> | undefined): number | null {
  const [yes, no] = [p?.cells.approved?.value ?? null, p?.cells.denied?.value ?? null];
  return yes === null || no === null ? null : approvedShareOfDecisions(yes, no);
}

/** Two shares this many points apart or closer read as the same. */
const SAME_POINTS = 2;

/** A period's share against an earlier one's, as the chip beside it: "Down from 68% in FY2025". */
export function shareTrend(now: number, before: number | null, when: string): FigureTrend | undefined {
  if (before === null) return undefined;
  const moved = Math.round(now * 100) - Math.round(before * 100);
  if (Math.abs(moved) <= SAME_POINTS) return { text: `About the same as ${when}`, dir: "level", tone: "neutral" };
  return moved > 0
    ? { text: `Up from ${formatWholeShare(before)} ${when}`, dir: "up", tone: "good" }
    : { text: `Down from ${formatWholeShare(before)} ${when}`, dir: "down", tone: "bad" };
}

/** "USCIS approved 27% of the VAWA self-petitions it decided: 1,527 approved and 4,152 denied", or null without a share. */
export function shareSentence(p: Pick<FigurePoint, "cells">, noun: string): string | null {
  const share = shareApproved(p);
  return share === null
    ? null
    : `USCIS approved ${formatWholeShare(share)} of the ${noun} it decided: ${p.cells.approved!.text} approved and ${p.cells.denied!.text} denied`;
}
