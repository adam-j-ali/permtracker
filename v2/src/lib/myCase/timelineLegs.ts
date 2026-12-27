/**
 * The waiting side's timeline read as legs, the way a flight is: each step's first day on the left, its last on the
 * right and the days between, with what happened on the way; and where all the days so far went, a part for each step.
 * Pure: the path already carries every date (timeline.ts), and the only "today" is the one it's given.
 */
import { dayNumber, daysBetween } from "@convex/lib/time";
import type { RoadWindow } from "@/lib/caseRoadView";
import { likelyLead } from "@convex/lib/expectedStage";
import { NVC_REACHES } from "@/lib/nvcOwnDay";

import { SPAN, type PathEvent, type PathStep, type TimelinePath } from "./timeline";

export interface LegDay {
  date: string;
  /** What happened that day: "Filed". A day another step gave says its step: "I-140 approved". */
  label: string;
  /** The case's own field that holds the day, when this step does. */
  field?: string;
}

export interface LegStop extends PathEvent {
  /** Its day of the leg, counted from the leg's first ("day 57"); null on a leg with one date. */
  day: number | null;
  /** Where it falls on the leg's line, 0 to 1. */
  at: number | null;
}

export interface Leg {
  start: LegDay | null;
  end: LegDay | null;
  /** Days the leg took, or has run; null when it has fewer than two days to count between. */
  days: number | null;
  /** Still running: the line stops at today and the rest of it is what's likely, or nothing. */
  open: boolean;
  /** How much of the line the days so far fill, 0 to 1: all of it unless what's likely is drawn after them. */
  filled: number;
  /** The likely days on the line, 0 to 1, when the end of an open leg can be estimated. */
  likely: { from: number; to: number } | null;
  /** What happened between its two ends, in order. */
  stops: LegStop[];
  /** Dates still ahead, nearest first. */
  ahead: PathEvent[];
}

/** An estimate that ends just after today still leaves room to draw it, and one years ahead leaves room for the days so far. */
const FILL = { least: 0.3, most: 0.8 };

const dayOf = (e: PathEvent): LegDay => ({ date: e.date, label: e.label, ...(e.field ? { field: e.field } : {}) });
const said = (phrase: string): string => phrase.replace(": ", " ");

export function legOf(step: PathStep, path: TimelinePath, window: RoadWindow | null, today: string): Leg {
  const past = step.events.filter((e) => !e.ahead);
  const ahead = step.events.filter((e) => e.ahead);
  // A step filed and decided on one day has two dates that day: each end reads its own field first.
  const ends = SPAN[step.key];
  const named = (date: string, end: 0 | 1): LegDay => {
    const that = step.events.filter((e) => e.date === date);
    const own = that.find((e) => e.field === ends?.[end]) ?? that.at(-end);
    if (own) return dayOf(own);
    const owner = path.steps.find((s) => s.events.some((e) => e.date === date));
    const other = owner?.events.find((e) => e.date === date);
    // Another step's day is named with its step ("I-130 approved"); the consulate's days say whose they are ("NVC case created").
    return { date, label: !other ? "" : owner?.key === "consulate" ? other.label : said(other.phrase) };
  };
  const running = step.state === "now";
  const estimate = running && window ? window : null;
  // The day an estimate counts from is the leg's first when the step has no filing of its own (NVC's sent day).
  const began = step.span?.start ?? (running ? (estimate?.started ?? past[0]?.date) : undefined) ?? null;
  const open = step.span ? step.span.open : running && began !== null;
  const ended = step.span && !step.span.open ? step.span.end : null;
  if (!began || (!open && !ended)) {
    const one = past.at(-1) ?? null;
    const first = past.length > 1 ? past[0]! : null;
    return {
      start: first ? dayOf(first) : one ? dayOf(one) : null,
      end: first && one ? dayOf(one) : null,
      days: first && one ? daysBetween(first.date, one.date) : null,
      open: false,
      filled: 1,
      likely: null,
      stops: first && one ? stopsOf(past, first.date, one.date, 1) : [],
      ahead,
    };
  }
  const to = ended ?? today;
  const days = Math.max(0, daysBetween(began, to));
  const first = named(began, 0);
  const start = first.label ? first : { ...first, label: estimate?.startedAs ?? "" };
  if (!open) return { start, end: named(to, 1), days, open, filled: 1, likely: null, stops: stopsOf(past, began, to, 1), ahead };

  let filled = 1;
  let likely: Leg["likely"] = null;
  if (estimate && estimate.to > today) {
    const whole = Math.max(1, dayNumber(estimate.to) - dayNumber(began));
    filled = Math.min(FILL.most, Math.max(FILL.least, days / whole));
    const left = Math.max(1, dayNumber(estimate.to) - dayNumber(today));
    const from = Math.max(0, dayNumber(estimate.from) - dayNumber(today)) / left;
    // Never a sliver: a one-day estimate still shows as a band.
    likely = { from: Math.min(filled + (1 - filled) * from, 1 - (1 - filled) * 0.35), to: 1 };
  }
  return { start, end: null, days, open, filled, likely, stops: stopsOf(past, began, today, filled), ahead };
}

/** The dates between a leg's two ends, each with its day and its place on the part of the line that's behind. */
function stopsOf(past: readonly PathEvent[], from: string, to: string, filled: number): LegStop[] {
  const length = daysBetween(from, to);
  return past
    .filter((e) => e.date !== from && e.date !== to)
    .map((e) => {
      const day = daysBetween(from, e.date);
      const inside = length > 0 && day > 0 && day < length;
      return { ...e, day: inside ? day : null, at: inside ? (day / length) * filled : null };
    });
}

/** What the end of an open leg is called: the estimate's own words, or the day it is. */
export const likelyWords = (w: RoadWindow, today: string): string =>
  w.basis === "nvc" ? NVC_REACHES : w.to < today ? "Was likely" : `${likelyLead(w)} decided`;

export interface StepDays {
  key: string;
  label: string;
  days: number;
  /** The step the person is at. */
  here: boolean;
  /** Days between two steps, when nothing was pending. */
  between: boolean;
}

/** A stretch of the road in order: the step it was at, by its place on the path, or -1 between two steps. */
export interface RoadStretch {
  step: number;
  days: number;
}

/**
 * The days so far in the order they passed: every day from the road's first date to today (or its last, once it's finished) counted
 * once. A day two steps share goes to the later one, the step the road was at; a day no step was pending is between
 * steps. So the parts add up to the whole.
 */
export function roadStretches(path: TimelinePath, today: string): RoadStretch[] {
  const past = path.steps.flatMap((s) => s.events.filter((e) => !e.ahead).map((e) => e.date)).sort();
  if (past.length === 0) return [];
  const legs = path.steps.map((s) => {
    if (s.span) return { from: s.span.start, to: s.span.end };
    const first = s.state === "now" ? s.events.find((e) => !e.ahead)?.date : undefined;
    return first ? { from: first, to: today } : null;
  });
  const from = [past[0]!, ...legs.flatMap((l) => (l ? [l.from] : []))].sort()[0]!;
  const to = path.steps.some((s) => s.state === "now") ? today : [past.at(-1)!, ...legs.flatMap((l) => (l ? [l.to] : []))].sort().at(-1)!;
  const cuts = [...new Set([from, to, ...legs.flatMap((l) => (l ? [l.from, l.to] : []))])].filter((d) => d >= from && d <= to).sort();
  const stretches: RoadStretch[] = [];
  cuts.slice(0, -1).forEach((a, i) => {
    const b = cuts[i + 1]!;
    let at = -1;
    legs.forEach((l, n) => {
      if (l && l.from <= a && l.to >= b) at = n;
    });
    const last = stretches.at(-1);
    if (last?.step === at) last.days += daysBetween(a, b);
    else stretches.push({ step: at, days: daysBetween(a, b) });
  });
  return stretches;
}

/** Where the days so far went, a part for each step in the path's order, with the days between steps last. */
export function daysByStep(path: TimelinePath, today: string, hereKey: string | null): StepDays[] {
  const days = new Map<number, number>();
  for (const s of roadStretches(path, today)) days.set(s.step, (days.get(s.step) ?? 0) + s.days);
  return [
    ...path.steps.flatMap((s, n) => {
      const spent = days.get(n) ?? 0;
      return spent > 0 ? [{ key: String(s.key), label: s.title, days: spent, here: s.key === hereKey, between: false }] : [];
    }),
    ...((days.get(-1) ?? 0) > 0 ? [{ key: "between", label: "Between steps", days: days.get(-1)!, here: false, between: true }] : []),
  ];
}
