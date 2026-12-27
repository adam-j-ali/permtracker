import { myCaseRoad, type MyRoadAsk } from "@/lib/myCase/road";

/**
 * Setup for someone waiting on their own green card, one question a screen: what they're waiting on, then a number
 * from their case (or, with none to hand, the day it was filed), then at most two of the facts their road still lacks,
 * then their home. The account is made before the first question, so the bar starts with that stage done.
 */
export const SETUP_STAGES = ["account", "goal", "number", "line", "home"] as const;
export type SetupStage = (typeof SETUP_STAGES)[number];

/**
 * The case manager's setup, under the same bar: the account made, which job (one tap, or skipped), their cases by
 * number, what each case gets, then their dashboard.
 */
export const MANAGING_STAGES = ["account", "role", "cases", "preview", "home"] as const;
export type ManagingStage = (typeof MANAGING_STAGES)[number];

/** How far into the stage a person is shown to be the moment it opens: the next stage looks started, never empty. */
export const PRE_STARTED = 0.3;

/** The most facts setup asks after the number; the rest wait on the case page, one at a time. */
export const MAX_SETUP_ASKS = 2;

export interface SetupProgress {
  /** 0 to 1: never 0, and 1 only on the last stage. */
  share: number;
  /** The part of `share` that is stages already finished (drawn done); the rest is the stage the person is on. */
  done: number;
  /** What the bar says beside it. */
  words: string;
  /** The question this is, of the three setup asks ("Question 2 of 3"), for a screen reader; null on the last stage. */
  question: { at: number; of: number } | null;
}

/**
 * The bar for a stage: the stages behind it full, the one it's on already part full, and `within` (0 up to 1) moving it
 * on while a stage has more than one screen. The words count down to the end: "Account made" on the first question,
 * "2 to go", then "Last one", then "All set". `stages` is the side's list (the waiting side's by default): the account
 * first, the home last, the screens between them asked in turn.
 */
/**
 * `count`: the questions themselves, where a stage can hold more than one (waitingCount). Without it each stage between
 * the account and the home is one question.
 */
export function setupProgress(stage: string, within = 0, stages: readonly string[] = SETUP_STAGES, count?: SetupCount): SetupProgress {
  const total = stages.length;
  const last = stages[total - 1];
  // A stage the list doesn't hold is read as its first question, so the bar is never empty.
  const done = Math.max(1, stages.indexOf(stage));
  if (stage === last) return { share: 1, done: 1, words: "All set", question: null };
  const step = Math.min(0.95, Math.max(0, within));
  const share = (done + PRE_STARTED + (1 - PRE_STARTED) * step) / total;
  const asked = stages.slice(1, -1);
  const at = done;
  const left = count ? count.left : asked.length - at + 1;
  const words = at === 1 ? "Account made" : left === 0 ? "Almost done" : left === 1 ? "Last one" : `${left} to go`;
  return { share, done: done / total, words, question: count ? count.question : { at, of: asked.length } };
}

export interface SetupCount {
  /** Questions still to answer, this one included. */
  left: number;
  /** Which question this is; null on a screen that asks nothing (the person's own road). */
  question: { at: number; of: number } | null;
}

/**
 * The waiting side's questions, counted down so the number never goes back up: what they're waiting on, a number, then
 * `asks` optional ones. Until the road says how many it still lacks, the most it can ask is counted. `at` is the
 * optional question's own place, from 0.
 */
export function waitingCount(screen: "goal" | "number" | "answer" | "line", asks = MAX_SETUP_ASKS, at = 0): SetupCount {
  const of = 2 + asks;
  if (screen === "goal") return { left: of, question: { at: 1, of } };
  if (screen === "number") return { left: of - 1, question: { at: 2, of } };
  if (screen === "answer") return { left: asks, question: null };
  return { left: asks - at, question: { at: 3 + at, of } };
}

/**
 * The facts setup asks once the road has its number or its filing day: the road's own questions, in the case page's
 * order (myCaseRoad), with what setup has already asked left out. A road started without a number asks its filing day
 * first, since nothing else dates it. Never the goal (setup asked it) and never a number (setup just asked for one).
 */
export function setupAsks(caseData: Record<string, unknown>, { noNumber = false }: { noNumber?: boolean } = {}): MyRoadAsk[] {
  const skip = new Set<string>(["goal"]);
  const asks: MyRoadAsk[] = [];
  // Each answer skipped in turn shows the one after it; a road asks a handful at most.
  for (let i = 0; i < 12; i++) {
    const ask = myCaseRoad(caseData, { skip }).ask;
    if (!ask || skip.has(ask.field)) break;
    skip.add(ask.field);
    if (ask.kind === "goal" || ask.kind === "number") continue;
    asks.push(ask);
  }
  const ordered = noNumber ? [...asks.filter((a) => a.kind === "date"), ...asks.filter((a) => a.kind !== "date")] : asks;
  return ordered.slice(0, MAX_SETUP_ASKS);
}

/** Where setup opens for an account that already holds some of its answers (a reload, another device). */
export function setupStart({ road, visa, carried }: { road: Record<string, unknown> | null; visa: boolean; carried: boolean }): "goal" | "number" | "answer" {
  if (carried) return "number";
  if (visa) return "answer";
  if (!road) return "goal";
  const steps = myCaseRoad(road).steps;
  const underWay = steps.some((s) => [...s.numbers, ...s.dates].some((f) => f.value));
  if (underWay) return "answer";
  const picked = typeof road.caseBasis === "string" || typeof road.ebCategory === "string";
  return picked ? "number" : "goal";
}
