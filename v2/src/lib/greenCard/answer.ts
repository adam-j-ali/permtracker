/**
 * The home's answer, in the shape its card prints it: what's coming ("PERM decision, likely around"), the day or the
 * months it should come in, large, and the sentence it rests on, small. Read from the estimate's own line and window
 * (homeForecast), never a second estimate. With no window the line is the answer.
 */
import { shortDate } from "@convex/lib/months";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { datedByEstimate, type RoadWindow } from "@/lib/caseRoadView";
import { NVC_REACHES } from "@/lib/nvcOwnDay";
import { monthWindow, type GreenCardHomeData } from "./home";
import { windowDays } from "./window";

export interface StepAnswer {
  /** What the figure is the day of; null when the line stands alone. */
  label: string | null;
  figure: string;
  /** Under the figure: the range, or the estimate's own sentence. */
  note: string | null;
  /** The answer is a question back: the case is missing the fact that would date it. */
  asks: boolean;
}

/** What ends each step, as the label over its day. Any other step is named by itself. */
const ENDS: Partial<Record<CaseRoadStepId, string>> = {
  pwd: "Wage determination",
  recruitment: "Filed with DOL",
  perm: "PERM decision",
  i130: "I-130 decision",
  i140: "I-140 decision",
  visa: "Your priority date reached",
  i485: "I-485 decision",
};

export function stepAnswer(
  data: Pick<GreenCardHomeData, "nowLine" | "nowWindow" | "nvc">,
  step: { id: CaseRoadStepId; name: string } | null,
): StepAnswer | null {
  const line = data.nowLine;
  if (!line) return null;
  const w = data.nowWindow;
  if (!w) return { label: null, figure: line, note: null, asks: /^(Add|Say) /.test(line) };
  const { today } = w;
  const what = data.nvc ? NVC_REACHES : step ? stepEnd(step.id, step.name) : "Next";
  const day = (iso: string) => shortDate(iso) ?? iso;
  if (w.to < today) return { label: what, figure: "Taking longer than most", note: line, asks: false };
  if (w.likely && w.likely > today) {
    // The estimate's line says these same days, so the range is all that's left to print.
    const note = w.from === w.to ? null : w.from > today ? `Between ${windowDays(w).join(" and ")}` : `By ${day(w.to)} at the latest`;
    return { label: `${what}, likely around`, figure: day(w.likely), note: data.nvc ? line : note, asks: false };
  }
  if (w.likely) return { label: what, figure: "Any day now", note: w.to > today ? `Likely by ${day(w.to)}` : null, asks: false };
  const figure = w.from <= today ? `By ${day(w.to)}` : monthWindow(w.from, w.to);
  return { label: `${what}, likely`, figure, note: line, asks: false };
}

/** The same answer for a case with no sentence beside it: its card on the calendar, its card on the cases page. */
export function windowAnswer(c: object, w: RoadWindow, stepName: string, today: string): { label: string; figure: string; range: string | null } {
  const a = stepAnswer(
    { nowLine: " ", nowWindow: { started: null, from: w.from, to: w.to, likely: w.likely ?? null, today }, nvc: null },
    { id: w.step, name: w.basis === "nvc" ? NVC_REACHES : (datedByEstimate(c, w.step) ?? stepName) },
  )!;
  return { label: a.label!, figure: a.figure, range: a.note?.trim() || null };
}

/** What ends a step, by itself: "PERM decision", "Wage determination". */
export const stepEnd = (step: CaseRoadStepId, name: string): string => ENDS[step] ?? name;

/** And in a few words, under a form that's waiting: "Likely around Jan 13, 2027", "Longer than most". */
export function windowBrief(w: RoadWindow, today: string): string {
  const { label, figure } = windowAnswer({}, w, "", today);
  if (label.endsWith("likely around")) return `Likely around ${figure}`;
  if (label.endsWith("likely")) return `Likely ${figure.startsWith("By ") ? `by ${figure.slice(3)}` : figure}`;
  return figure === "Taking longer than most" ? "Longer than most" : figure;
}
