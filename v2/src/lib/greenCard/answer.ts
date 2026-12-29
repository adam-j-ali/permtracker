/**
 * The home's answer, in the shape its card prints it: what's coming ("PERM decision, likely around"), the day or the
 * months it should come in, large, and the sentence it rests on, small. Read from the estimate's own line and window
 * (homeForecast), never a second estimate. With no window the line is the answer.
 */
import { expectedStage, likelyLead, withStage, type ExpectedStage } from "@convex/lib/expectedStage";
import { lowerFirst } from "@convex/lib/format";
import { shortDate } from "@convex/lib/months";
import { datedByEstimate, type RoadWindow, type WindowStepId } from "@/lib/caseRoadView";
import type { CaseStepResult } from "@/lib/caseStepEstimate";
import { postedTimeWords } from "@/lib/caseStepEstimates";
import { NVC_REACHES } from "@/lib/nvcOwnDay";
import { daysBetween } from "@convex/lib/time";
import { monthWindow, type GreenCardHomeData } from "./home";
import { whenWords } from "./whenWords";
import { windowDays, type StepWindow } from "./window";

export interface StepAnswer {
  /** What the figure is the day of; null when the line stands alone. */
  label: string | null;
  figure: string;
  /** Under the figure: the range, or the estimate's own sentence. */
  note: string | null;
  /** The answer is a question back: the case is missing the fact that would date it. */
  asks: boolean;
  /** How near the day is, for the sign beside it (components/data/ExpectedSign.tsx). */
  stage: ExpectedStage | null;
}

/** A case DOL's line has passed with no day to name: the day it was filed, and how long it has waited. */
export interface LongWait {
  step: "perm" | "pwd";
  since: string;
  days: number;
}

/**
 * Whether DOL's line has gone past a case the estimate can't date: a wage request behind the line, or a PERM out of
 * filing order. One at a stage no one can date (an appeal) is measured by its stage instead, and isn't running long.
 */
export function longWait(e: CaseStepResult, today: string): LongWait | null {
  if (e.step === "pwd") return e.pwd.passed ? { step: "pwd", since: e.filingDate, days: daysBetween(e.filingDate, today) } : null;
  const est = e.step === "perm" ? e.perm.estimate : null;
  if (e.step !== "perm" || est?.kind !== "no-date" || est.age.of !== "this-case") return null;
  return { step: "perm", since: e.filingDate, days: est.age.days };
}

/** "Waiting since Nov 3, 2025". */
export const waitingSince = (long: LongWait): string => `Waiting since ${shortDate(long.since) ?? long.since}`;

/** The petitions, named as the case's own is: the I-140, an EB-4's I-360, an EB-5's I-526, an H-1B petition. */
const PETITIONS: ReadonlySet<WindowStepId> = new Set<WindowStepId>(["i140", "visaPetition"]);
/** What ends each other step, as the label over its day. A step that isn't here is named by itself. */
const ENDS: Partial<Record<WindowStepId, string>> = {
  pwd: "Wage determination",
  recruitment: "Filed with DOL",
  perm: "PERM decision",
  i130: "I-130 decision",
  visa: "Your priority date reached",
  i485: "I-485 decision",
};

export function stepAnswer(
  data: Pick<GreenCardHomeData, "nowLine" | "nowWindow" | "nvc" | "nowLong">,
  step: { id: WindowStepId; name: string } | null,
): StepAnswer | null {
  const long = data.nowLong;
  if (long) {
    return { label: stepEnd(long.step, step?.name ?? ""), figure: waitingSince(long), note: [`${long.days.toLocaleString("en-US")} days so far.`, data.nowLine?.trim()].filter(Boolean).join(" "), asks: false, stage: "late" };
  }
  const line = data.nowLine;
  if (!line) return null;
  const w = data.nowWindow;
  if (!w) return { label: null, figure: line, note: null, asks: /^(Add|Say) /.test(line), stage: null };
  const { today } = w;
  const what = data.nvc ? NVC_REACHES : step ? stepEnd(step.id, step.name) : "Next";
  const day = (iso: string) => whenWords(w, iso);
  const stage = expectedStage(w, today);
  // The figure is the day the sentence would say again: what's left to say is whose time it was.
  if (w.to < today) return { label: `${what}, was likely by`, figure: day(w.to), note: w.datedBy ?? line, asks: false, stage };
  if (w.likely && w.likely > today) {
    // The estimate's line says these same days, so the range is all that's left to print.
    const note = w.from === w.to ? null : w.from > today ? `Between ${windowDays(w).join(" and ")}` : `By ${day(w.to)} at the latest`;
    // A window by month keeps its own sentence, which says whose estimate it is and what USCIS posts.
    const said = data.nvc || (w.byMonth && line.trim()) ? line : note;
    return { label: `${what}, ${lowerFirst(likelyLead(w))} around`, figure: day(w.likely), note: said, asks: false, stage };
  }
  const figure = w.from <= today ? `By ${day(w.to)}` : monthWindow(w.from, w.to);
  // A planner's sentence, and an estimate's once its likeliest day has come, say only what the figure does.
  return { label: `${what}, likely`, figure, note: w.sentenceRepeats || (w.likely && !data.nvc) ? null : line, asks: false, stage };
}

/** The answer as one text, for a chat: how near the day is, then the step's own sentence. */
export function answerSaid(data: Parameters<typeof stepAnswer>[0]): string | null {
  const a = stepAnswer(data, null);
  return a && withStage(a.stage, data.nowLong ? `${a.figure}. ${a.note}` : (data.nowLine ?? a.figure));
}

/** The day an estimate prints, so a list in date order puts it there: its likeliest while that's ahead, else its last. */
export const printedDay = (w: Pick<RoadWindow, "likely" | "to">, today: string): string => (w.likely && w.likely > today ? w.likely : w.to);

/** The same answer for a case with no sentence beside it: its card on the calendar, its card on the cases page. */
export function windowAnswer(c: object, w: RoadWindow, stepName: string, today: string): { label: string; figure: string; range: string | null; stage: ExpectedStage | null } {
  const a = stepAnswer(
    { nowLine: " ", nowWindow: { ...stepWindow(w, null), today }, nvc: null },
    { id: w.step, name: w.basis === "nvc" ? NVC_REACHES : (datedByEstimate(c, w.step) ?? stepName) },
  )!;
  return { label: a.label!, figure: a.figure, range: a.note?.trim() || null, stage: a.stage };
}

/** Whose time a window is, when it's USCIS's posted one ("USCIS's posted time (as of Dec 15, 2026)"). */
export const postedBy = (w: Pick<RoadWindow, "basis" | "postedOn">): string | undefined => (w.basis === "posted" ? postedTimeWords(w.postedOn, (iso) => shortDate(iso) ?? iso) : undefined);

/** A road's window as the bar and the answer read it, counted from the day its wait began. */
export const stepWindow = (w: RoadWindow, started: string | null): StepWindow => ({
  step: w.step,
  started: w.started ?? started,
  startedAs: w.startedAs,
  from: w.from,
  to: w.to,
  likely: w.likely ?? null,
  byMonth: w.byMonth,
  openEnd: w.openEnd,
  opens: w.opens,
  passed: w.passed,
  datedBy: postedBy(w),
});

/** What ends a step, by itself: "PERM decision", "Wage determination". */
export const stepEnd = (step: WindowStepId, name: string): string => (PETITIONS.has(step) ? `${name} decision` : (ENDS[step] ?? name));

/** And in a few words, under a form that's waiting: "Likely around Jan 13, 2027", "Now likely around Jan 30, 2027", "Was likely by Dec 12, 2026". */
export function windowBrief(w: RoadWindow, today: string): string {
  const { label, figure } = windowAnswer({}, w, "", today);
  if (label.endsWith("likely around")) return `${likelyLead(w)} around ${figure}`;
  if (label.endsWith("was likely by")) return `Was likely by ${figure}`;
  return `${likelyLead(w)} ${figure.replace(/^By /, "by ")}`;
}
