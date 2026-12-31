import { MONTH_ROWS, type SideFigure, type StepFigure, type StepMonth } from "@/lib/reportedSummary";
import { LAST_MONTHS, parseTimeFrame, timeFrameDays, type LastMonths } from "@/lib/timeFrame";
import { monthFromIndex, monthIndex, shiftMonth } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";
import { formatInt } from "@convex/lib/format";

/**
 * One reported step's figure over any time frame a reader picks. The hourly build works out the standing figures
 * (scripts/lib_reported_summary.py); a picked frame can't be worked out ahead, so this does the same arithmetic over
 * the step's own stored cases ("days:<basis>:<step>"), which leave private timelines out: only the cases listed in public. Both sides are held to one fixture,
 * scripts/data/step_times_parity.json, so the last 6 months reads the same whichever worked it out.
 */
/** The categories an employment step can be narrowed to; the build's READER_CATEGORIES holds the same keys. */
export const STEP_CATEGORIES = { eb1: "EB-1", eb2: "EB-2", "eb2-niw": "EB-2 NIW", eb3: "EB-3", "eb3-ew": "EB-3 other workers" } as const;
export type StepCategory = keyof typeof STEP_CATEGORIES;
const CATEGORY_KEYS = Object.keys(STEP_CATEGORIES) as StepCategory[];
/** Whose cases a figure counts, in the picker's order: all of employment, one of its categories, or family. */
export const STEP_BASES = ["employment", ...CATEGORY_KEYS, "family"] as const;
export type StepBasis = (typeof STEP_BASES)[number];
export const BASIS_LABEL: Readonly<Record<StepBasis, string>> = { employment: "Every employment category", ...STEP_CATEGORIES, family: "Family-based" };

/** Which day places a case in the frame: the day the step finished, or the day it started. */
export const COUNTED_BY = ["finished", "started"] as const;
export type CountedBy = (typeof COUNTED_BY)[number];

/** No figure from fewer cases (FLOOR in lib_reported_summary.py). */
export const STEP_FLOOR = 5;
/** Under ten cases "9 in 10" is the one longest wait, so it isn't given (NINE_IN_TEN_FLOOR in scripts/lib_reported_summary.py). */
export const NINE_IN_TEN_FLOOR = 10;

/** A step a reader can pick, and whose cases it holds. */
export interface StepChoice {
  id: string;
  label: string;
  /** The part of the journey it belongs to, in words. */
  group: string;
  /** Whether it counts only timelines this site checked. */
  verified: boolean;
  bases: readonly StepBasis[];
}

/** The kind of case a step is asked about: the one wanted where the step holds it, else its first. */
export const basisFor = (choice: Pick<StepChoice, "bases"> | undefined, wanted: StepBasis): StepBasis =>
  choice && !choice.bases.includes(wanted) ? choice.bases[0]! : wanted;

/** What a request asks for: a step, whose cases, the time frame and which day counts. Null when any part isn't one. */
export function parseStepAsk(q: { step?: string | null; basis?: string | null; time?: string | null; by?: string | null }) {
  const step = q.step ?? "";
  const basis = STEP_BASES.find((b) => b === (q.basis || "employment"));
  const by = COUNTED_BY.find((b) => b === (q.by || "finished"));
  const time = parseTimeFrame(q.time || "6");
  return /^[a-z0-9-]{2,30}$/.test(step) && basis && by && time ? { step, basis, by, time } : null;
}

/** The step's cases as stored: [the day it finished, counted from `from`, and the days it took], oldest first. */
export interface StepDays {
  today: string;
  from: string;
  rows: readonly (readonly [number, number])[];
  /** The day each case with no end reported began, counted from `from`; absent before Dec 31 2026. */
  open?: readonly number[];
}

export interface StepTimes extends Pick<StepFigure, "n" | "median" | "p25" | "p75" | "mean" | "p90" | "within" | "open" | "openLonger"> {
  /** The day the cases were last counted. */
  asOf: string;
  /** The first and last day the frame covers. */
  from: string;
  to: string;
  /** The step's cases over all time. */
  allTime: number;
  /** The last months by the month each case finished, whatever frame was picked, oldest first. */
  months: readonly StepMonth[];
}

/** The most steps one request counts over a picked time frame: a list of them draws one request. */
export const STEPS_AT_ONCE = 40;

/** One step at one place over a picked time frame: the count always, the days only over the floor. */
export type PlaceFigure = Pick<StepFigure, "n" | "median" | "open"> & { p90?: number | null };

/** What a picked frame needs to redraw a step: its words, never its figures. */
export type StepRowName = Pick<StepFigure | SideFigure, "id" | "label" | "group" | "verified" | "note">;

export const stepNames = (steps: readonly StepRowName[]): StepRowName[] => steps.map(({ id, label, group, verified, note }) => ({ id, label, group, verified, note }));

export function parseStepDays(body: string | null): StepDays | null {
  if (!body) return null;
  const d = JSON.parse(body) as Partial<StepDays>;
  return typeof d.today === "string" && typeof d.from === "string" && Array.isArray(d.rows) ? (d as StepDays) : null;
}

/**
 * Who isn't in a frame's figure, the build's still_waiting rule: began within the frame or the long wait before it, and
 * report no end; `openLonger` of those have waited longer than `p75` as of the day the cases were counted.
 */
function stillWaiting(stored: StepDays, frame: { from: string; to: string }, p75: number | null): Pick<StepTimes, "open" | "openLonger"> {
  if (!stored.open) return {};
  const zero = dayNumber(stored.from);
  const [lo, hi, today] = [dayNumber(frame.from) - zero - (p75 ?? 0), dayNumber(frame.to) - zero, dayNumber(stored.today) - zero];
  const began = stored.open.filter((day) => day >= lo && day <= hi);
  const said = (n: number) => (n >= STEP_FLOOR ? n : null);
  return { open: said(began.length), openLonger: p75 === null ? null : said(began.filter((day) => today - day > p75).length) };
}

/** The range half of the finished cases fell in, in everyday words: "typically 71 to 140 days". */
export function typicalWords(p25: number, p75: number): string {
  return p25 === p75 ? `typically ${formatInt(p25)} days` : `typically ${formatInt(p25)} to ${formatInt(p75)} days`;
}

/** A reported step's figure as `waitSentences` reads it. */
export type WaitFigure = Pick<StepFigure, "n" | "median" | "p25" | "p75" | "open" | "openLonger">;

/**
 * One reported step's figure in everyday sentences, the only words it's said in: `done` over the people who finished,
 * `waiting` over the people who aren't in the figure. Either is null where the count is too small to say. `span` says a
 * length its own way where the figure beside it is in months (officeWait.ts `waitWords`).
 */
export function waitSentences(s: WaitFigure, span: (days: number) => string = (days) => `${formatInt(days)} days`): { done: string | null; waiting: string | null } {
  const done =
    s.median === null || s.p25 === null || s.p75 === null
      ? null
      : `Half of the ${formatInt(s.n)} people who finished waited ${span(s.median)} or less, ${typicalWords(s.p25, s.p75)}.`;
  const waiting = !s.open
    ? null
    : [
        `${formatInt(s.open)} more people are still waiting, or haven't posted that they finished.`,
        s.openLonger && s.p75 !== null ? `${formatInt(s.openLonger)} of them have waited longer than ${span(s.p75)}.` : null,
      ]
        .filter(Boolean)
        .join(" ");
  return { done, waiting };
}

/** The one line a long list keeps for the people who aren't in a figure; null under the floor. */
export const stillWaitingShort = (open: number | null | undefined): string | null => (open ? `${formatInt(open)} still waiting` : null);

/** Why a wait past the range is no sign of trouble, under "How sure is this?". */
export const HOW_SURE =
  "People post these dates themselves and nobody checks them. Some never come back to say they finished, and some can't be approved until a visa number is available. So waiting longer than the range is common and doesn't mean something's wrong.";

/** Each mark's most days, the build's WITHIN: a calendar month runs 28 to 31 days, so a case at the line is inside. */
const WITHIN = [[1, 31], [2, 62], [3, 92], [6, 184], [12, 366]] as const;

/** A half goes to the even whole number, as the build's rounding does. */
function roundEven(x: number): number {
  const low = Math.floor(x);
  return x - low === 0.5 ? low + (low % 2) : Math.round(x);
}

/** The value a share of the way along sorted days, between the two nearest cases (the build's inclusive method). */
function along(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const low = Math.floor(at);
  const a = sorted[low]!;
  return a + ((sorted[low + 1] ?? a) - a) * (at - low);
}

/** The figures over a list of cases' days; each null under the floor, with the count still said. */
export function figureOver(days: readonly number[]): Pick<StepTimes, "n" | "median" | "p25" | "p75" | "mean" | "p90" | "within"> {
  const s = [...days].sort((a, b) => a - b);
  const n = s.length;
  if (n < STEP_FLOOR) return { n, median: null, p25: null, p75: null, within: null };
  return {
    n,
    median: roundEven(along(s, 0.5)),
    p25: roundEven(along(s, 0.25)),
    p75: roundEven(along(s, 0.75)),
    mean: roundEven(s.reduce((t, d) => t + d, 0) / n),
    p90: n >= NINE_IN_TEN_FLOOR ? s[Math.ceil((9 * n) / 10) - 1]! : null,
    within: WITHIN.map(([months, most]) => [months, s.filter((d) => d <= most).length] as const),
  };
}

/** Each of the last months' finished cases and their middle wait, the build's rule: no median under the floor. */
function byMonth(stored: StepDays): StepMonth[] {
  const zero = dayNumber(stored.from);
  const last = stored.today.slice(0, 7);
  return Array.from({ length: MONTH_ROWS }, (_, i) => {
    const month = shiftMonth(last, i + 1 - MONTH_ROWS);
    const [lo, hi] = [dayNumber(`${month}-01`) - zero, dayNumber(`${shiftMonth(month, 1)}-01`) - zero];
    const { n, median } = figureOver(stored.rows.filter(([end]) => end >= lo && end < hi).map(([, took]) => took));
    return { month, n, median };
  });
}

/** The first day a picked frame can reach back to: before it, almost nobody's dates are in the reports. */
export const EARLIEST = "2019-01-01";

/**
 * Which picks of the time frame box have a figure under at least one of the steps it stands above. Packed, since a page
 * carries it: `bits` is one character a month from EARLIEST's ("1" where STEP_FLOOR or more cases fall in it).
 */
export interface HeldFrames {
  bits: string;
  /** The "last so many months" choices with that many. */
  spans: LastMonths[];
}

export function heldFrames(lists: readonly StepDays[], by: CountedBy = "finished"): HeldFrames {
  const first = monthIndex(EARLIEST);
  const months = new Set<number>();
  const spans = new Set<LastMonths>();
  for (const stored of lists) {
    const zero = dayNumber(stored.from);
    const counts = new Map<number, number>();
    for (const [end, took] of stored.rows) {
      const at = monthIndex(dayFromNumber(zero + (by === "finished" ? end : end - took))) - first;
      if (at >= 0) counts.set(at, (counts.get(at) ?? 0) + 1);
    }
    for (const [at, n] of counts) if (n >= STEP_FLOOR) months.add(at);
    for (const span of LAST_MONTHS) if (stepTimes(stored, timeFrameDays({ kind: "last", months: span }, stored.today, stored.from), by).n >= STEP_FLOOR) spans.add(span);
  }
  const bits = Array.from({ length: months.size === 0 ? 0 : Math.max(...months) + 1 }, (_, i) => (months.has(i) ? "1" : "0")).join("");
  return { bits, spans: LAST_MONTHS.filter((m) => spans.has(m)) };
}

/** Several lists' picks as one: a box over all of them offers what any one of them answers. */
export function joinHeld(all: readonly HeldFrames[]): HeldFrames {
  const length = Math.max(0, ...all.map((h) => h.bits.length));
  return {
    bits: Array.from({ length }, (_, i) => (all.some((h) => h.bits[i] === "1") ? "1" : "0")).join(""),
    spans: LAST_MONTHS.filter((m) => all.some((h) => h.spans.includes(m))),
  };
}

/** The packed picks as the time frame box takes them; nothing where they weren't read, so it offers them all. */
export function heldChoices(held: HeldFrames | undefined): { held?: string[]; spans?: LastMonths[] } {
  if (!held) return {};
  const first = monthIndex(EARLIEST);
  return { held: [...held.bits].flatMap((bit, i) => (bit === "1" ? [monthFromIndex(first + i)] : [])), spans: held.spans };
}

/** The step's figure over the cases whose finishing (or starting) day falls in the frame, both ends included. */
export function stepTimes(stored: StepDays, frame: { from: string; to: string }, by: CountedBy = "finished"): StepTimes {
  const zero = dayNumber(stored.from);
  const [lo, hi] = [dayNumber(frame.from) - zero, dayNumber(frame.to) - zero];
  const at = ([end, took]: readonly [number, number]) => (by === "finished" ? end : end - took);
  const figure = figureOver(stored.rows.filter((r) => at(r) >= lo && at(r) <= hi).map(([, took]) => took));
  return {
    ...figure,
    ...stillWaiting(stored, frame, figure.p75),
    asOf: stored.today,
    from: frame.from,
    to: frame.to,
    allTime: stored.rows.length,
    months: byMonth(stored),
  };
}
