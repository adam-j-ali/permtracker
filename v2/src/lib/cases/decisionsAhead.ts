/**
 * The dashboard's decisions coming: each case waiting on DOL or USCIS, with the days its decision is likely, soonest
 * first. The days are the case page's own (roadEstimateWindow over caseStepEstimate), so the two never name different
 * ones, and the words are the calendar's and the cases page's (windowBrief).
 */
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import { caseStepEstimate, caseStepInputOf, type CaseStepCase, type CaseStepResult } from "@/lib/caseStepEstimate";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";
import { roadEstimateWindow, type RoadViewStep, type RoadWindow } from "@/lib/caseRoadView";
import { stepEnd, windowBrief } from "@/lib/greenCard/answer";
import { daysBetween } from "@convex/lib/time";
import { MONTH_ABBR, monthTick, shiftMonth, shortDate } from "@convex/lib/months";

/** A case as dashboard.getWaitingCases sends it (convex/lib/waitingCase.ts), as far as its days go. */
export type DatedCase = CaseStepCase & { atDol: boolean; steps: readonly Pick<RoadViewStep, "id" | "name" | "state">[] };

export interface DecisionAhead<T> {
  c: T;
  agency: "DOL" | "USCIS";
  /** What's decided: "PERM decision", "Wage determination". */
  what: string;
  /** When, in a few words: "Likely around Jan 13, 2027", "Any day now", "Longer than most". */
  when: string;
  /** Its likely days; null once they're over, or once DOL's line has passed the case. */
  w: RoadWindow | null;
  /** Under a case running long: the day it was likely by, or since when it has waited. */
  long: string | null;
}

const day = (iso: string): string => shortDate(iso) ?? iso;

/** What windowBrief calls a case past its likely days. */
const LONG = "Longer than most";

/**
 * A PERM the estimate can't date because DOL's line has gone past it: since when it has waited, as the dashboard's
 * list and the case's own page say it. One at a stage no one can date (an appeal) is measured by its stage instead, and
 * isn't running long.
 */
export function longWait(e: CaseStepResult): string | null {
  const est = e.step === "perm" ? e.perm.estimate : null;
  if (e.step !== "perm" || est?.kind !== "no-date" || est.age.of !== "this-case") return null;
  return `Filed ${day(e.filingDate)}, ${est.age.days.toLocaleString("en-US")} days ago`;
}

/** The day a decision is listed by: its likeliest, else the last of its likely days. */
const listedBy = (w: RoadWindow | null): string => w?.likely ?? w?.to ?? "";

export function decisionsAhead<T extends DatedCase>(
  rows: readonly T[],
  corpus: AppCaseCorpus | null,
  figuresOf: (c: T) => StepFiguresPayload | null,
  today: string,
): DecisionAhead<T>[] {
  const out: DecisionAhead<T>[] = [];
  for (const c of rows) {
    const e: CaseStepResult = c.atDol ? caseStepEstimate(caseStepInputOf(c, corpus, today)) : { step: null };
    if (e.step === "perm" && e.perm.estimate?.kind === "no-date") {
      const long = longWait(e);
      if (long) {
        const name = c.steps.find((s) => s.id === "perm")?.name ?? "PERM";
        out.push({ c, agency: "DOL", what: stepEnd("perm", name), when: LONG, w: null, long });
      }
      continue;
    }
    const w = roadEstimateWindow(e, figuresOf(c), c as never, Object.fromEntries(c.steps.map((s) => [s.id, s.state])));
    const step = w ? c.steps.find((s) => s.id === w.step) : undefined;
    if (!w || !step) continue;
    const over = w.to < today;
    // A window that has passed is said only while the case is still at that step, as the calendar says it.
    if (over && step.state !== "now") continue;
    out.push({ c, agency: e.step ? "DOL" : "USCIS", what: stepEnd(w.step, step.name), when: windowBrief(w, today), w: over ? null : w, long: over ? `Was likely by ${day(w.to)}` : null });
  }
  return out.sort((a, b) => listedBy(a.w).localeCompare(listedBy(b.w)));
}

const many = (n: number, one: string, more: string): string => (n === 1 ? `1 ${one}` : `${n.toLocaleString("en-US")} ${more}`);

/** The line over the list: how many are running long, how many could come now, and when the next is likely. */
export function decisionsAnswer(list: readonly Pick<DecisionAhead<unknown>, "w" | "when">[]): string {
  const long = list.filter((d) => d.w === null).length;
  const now = list.filter((d) => d.when === "Any day now").length;
  const next = list.find((d) => d.w !== null && d.when !== "Any day now")?.when.replace(/^Likely/, "likely");
  const longWords = long > 0 ? `${many(long, "case is", "cases are")} taking longer than most` : "";
  const nowWords = now > 0 ? `${many(now, "decision", "decisions")} could come any day now` : "";
  if (longWords && nowWords) return `${longWords}, and ${nowWords}`;
  if (nowWords) return next ? `${nowWords}, and the next is ${next}` : nowWords;
  if (!next) return longWords;
  return longWords ? `${longWords}, and the next decision is ${next}` : `The next decision is ${next}`;
}

export interface DecisionScale {
  /** Where a day sits, 0 to 100, held to the two ends. */
  at: (day: string) => number;
  /** The first of a month, and its name: the year on the first one and on each January. */
  ticks: { at: number; label: string }[];
}

const monthStart = (day: string, plus = 0): string => `${shiftMonth(day.slice(0, 7), plus)}-01`;
const monthName = (day: string): string => MONTH_ABBR[Number(day.slice(5, 7)) - 1]!;

const EVERY = [1, 2, 3, 4, 6, 12, 24, 36] as const;
const MOST_TICKS = 5;

/** One scale for every row's days: from the first of this month to the end of the last one's month. */
export function decisionScale(windows: readonly RoadWindow[], today: string): DecisionScale {
  const first = monthStart(today);
  const furthest = windows.reduce((d, w) => (w.to > d ? w.to : d), today);
  const months: string[] = [];
  for (let i = 0, m = first; m <= furthest || i < 2; m = monthStart(first, ++i)) months.push(m);
  const last = monthStart(first, months.length);
  const span = daysBetween(first, last);
  const at = (day: string): number => Math.round(Math.min(100, Math.max(0, (daysBetween(first, day) / span) * 100)) * 10) / 10;
  const every = EVERY.find((n) => Math.ceil(months.length / n) <= MOST_TICKS) ?? 60;
  const ticks = months
    .filter((_, i) => i % every === 0)
    .map((m, i, kept) => ({ at: at(m), label: i === 0 || m.slice(0, 4) !== kept[i - 1]!.slice(0, 4) ? monthTick(m)! : monthName(m) }));
  return { at, ticks };
}
