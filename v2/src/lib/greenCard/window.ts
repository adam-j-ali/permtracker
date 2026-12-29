/**
 * The step a case is at, drawn as a bar against today: from the day the step started to the end of its likely window,
 * the window shaded, its likeliest day marked where the estimate has one, and today as a line. The home's hero and the
 * case page draw the same bar (src/components/data/WindowBar.tsx); the words beside it are the estimate's own line.
 */
import type { ExpectedWindow } from "@convex/lib/expectedStage";
import { daysBetween } from "@/lib/time";
import { monthDay, shortDate } from "@convex/lib/months";
import type { WindowStepId } from "@/lib/caseRoadView";
import { whenWords } from "./whenWords";

/** A step's likely window: days are "YYYY-MM-DD". */
export interface StepWindow extends ExpectedWindow {
  /** The step it ends, for the colour of the days waited (roadStepLook). */
  step: WindowStepId;
  /** The day the step started (its filing), when the case holds it. */
  started: string | null;
  /** What happened that day, when it wasn't a filing ("Sent"). */
  startedAs?: string;
  from: string;
  /** The likeliest day, when the estimate gives one (DOL's PERM estimate does; USCIS's posted spans don't). */
  likely: string | null;
  /** Its days stand for months: they're said as months. */
  byMonth?: true;
  /** Its end is the latest month named, or later. */
  openEnd?: true;
  /** The step's sentence says these days and nothing more, so it isn't printed under them. */
  sentenceRepeats?: true;
  /** Whose time it is, where it isn't our own estimate (postedBy). Under a day that's gone by it says enough. */
  datedBy?: string;
  /**
   * The window is the middle half of what others took from the same first day, and this is what they did ("filed"). It
   * forecasts nothing, so its days are named as theirs and none past it is late.
   */
  othersDid?: string;
  /** What the marked day is, when it isn't today ("Filed"). */
  markedAs?: string;
}

export interface WindowPicture {
  /** Where each mark sits along the bar, 0 to 100. */
  start: number;
  from: number;
  to: number;
  likely: number | null;
  today: number;
  /** The bar's two ends, for the ticks under it. */
  first: string;
  last: string;
  /** Where today stands: before the window, inside it, or past it. */
  where: "before" | "inside" | "past";
  /** True when the days before today or the window take a fixed share of the bar and only what follows is to scale. */
  squeezed: boolean;
}

/** The share of the bar the time gone takes on a squeezed bar. */
export const PAST_SHARE = 32;

/** "9 months", "6 weeks", "12 days": how long a case has waited, said the way people say it. */
export function waitedWords(days: number): string {
  if (days >= 60) return `${Math.round(days / 30.44)} months`;
  if (days >= 21) return `${Math.round(days / 7)} weeks`;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/**
 * "9 months so far", for inside the bar: only before the likely window opens and with the room for it. From then on the
 * days waited run under the window, so it's left to the words beside the bar. A step that's over has no "so far".
 */
export function waitedInBar(w: StepWindow, pic: WindowPicture, today: string): string | null {
  if (!w.started || w.markedAs || pic.where !== "before" || pic.today < PAST_SHARE) return null;
  return `${waitedWords(daysBetween(w.started, today))} so far`;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lays a window out along a bar that runs from the step's start (or the window, or today, whichever comes first) to the
 * window's end (or today, when the window has passed). Null for a window that isn't one: missing or reversed days.
 *
 * One straight scale would leave the likely days a sliver after a long wait, so when the days gone before today or the
 * window, whichever is first, are more than twice the days from there to the window's end, they take PAST_SHARE of the
 * bar and the rest is to scale: today always stands in the window where it is. One likely day has no span to make room
 * for, so its bar is always to scale: a case 9 months into 10 looks it.
 */
export function windowPicture(w: StepWindow, today: string): WindowPicture | null {
  if (!ISO.test(w.from) || !ISO.test(w.to) || !ISO.test(today) || w.to < w.from) return null;
  const started = w.started && ISO.test(w.started) && w.started <= w.from ? w.started : null;
  const first = [started ?? w.from, w.from, today].sort()[0]!;
  const last = [w.to, today].sort()[1]!;
  const span = Math.max(1, daysBetween(first, last));
  const near = today < w.from ? today : w.from;
  const gone = started ? daysBetween(started, near) : 0;
  const ahead = daysBetween(near, w.to);
  const squeezed = started !== null && w.from < w.to && today < w.to && gone > 2 * ahead;
  const clamp = (n: number) => Math.min(100, Math.max(0, n));
  const at = (d: string) => {
    if (!squeezed) return clamp((daysBetween(first, d) / span) * 100);
    return d <= near
      ? clamp((daysBetween(first, d) / gone) * PAST_SHARE)
      : clamp(PAST_SHARE + (daysBetween(near, d) / ahead) * (100 - PAST_SHARE));
  };
  const likely = w.likely && ISO.test(w.likely) && w.likely >= w.from && w.likely <= w.to ? at(w.likely) : null;
  return {
    start: at(started ?? first),
    from: at(w.from),
    to: at(w.to),
    likely,
    today: at(today),
    first,
    last,
    where: today < w.from ? "before" : today > w.to ? "past" : "inside",
    squeezed,
  };
}

/** A window's two days, "Jan 5" and "Jan 18, 2027": the first keeps its year only when the second's differs. */
export function windowDays(w: Pick<StepWindow, "from" | "to" | "byMonth" | "openEnd">): [string, string] {
  if (w.byMonth) return [whenWords(w, w.from), whenWords(w, w.to)];
  const first = w.from.slice(0, 4) === w.to.slice(0, 4) ? monthDay(w.from) : shortDate(w.from);
  return [first ?? w.from, shortDate(w.to) ?? w.to];
}

/** The window under its own shade: "Likely Mar 2 to Apr 20, 2027", or one day said once. */
export function spanLabel(w: Pick<StepWindow, "from" | "to" | "byMonth" | "openEnd">, today: string): string {
  const [from, to] = windowDays(w);
  return `${w.to < today ? "Was likely" : "Likely"} ${w.from === w.to ? `around ${to}` : `${from} to ${to}`}`;
}

/** The likeliest day's label under its tick: once the day has come and gone, it says so. Of others' days, the day half were done by. */
export function likelyLabel(likely: string, today: string, othersDid?: string, byMonth?: boolean): string {
  return `${othersDid ? `Half ${othersDid} by` : likely < today ? "Was likeliest" : "Likely"} ${whenWords({ byMonth }, likely)}`;
}

/** The bar in words, for a screen reader and the bar's own label. */
export function windowWords(w: StepWindow, pic: WindowPicture, today: string): string {
  const day = (d: string) => shortDate(d) ?? d;
  const started = w.started ? `Started ${day(w.started)}. ` : "";
  if (w.othersDid && w.started && w.likely) {
    return `${started}Half ${w.othersDid} by ${day(w.likely)}, and the middle half between ${day(w.from)} and ${day(w.to)}. ${w.markedAs ?? "Today"}, ${day(today)}, is day ${daysBetween(w.started, today)}.`;
  }
  const over = pic.where === "past";
  const said = (d: string) => whenWords(w, d);
  const oneDay = w.from === w.to;
  const likely = w.likely && !oneDay ? `, most likely around ${said(w.likely)}` : "";
  const where =
    pic.where === "before"
      ? `Today, ${day(today)}, is ${daysBetween(today, w.from).toLocaleString("en-US")} days before ${oneDay ? "it" : "the window opens"}.`
      : pic.where === "inside"
        ? `Today, ${day(today)}, is ${oneDay ? "that day" : "inside the window"}.`
        : `Today, ${day(today)}, is ${daysBetween(w.to, today).toLocaleString("en-US")} days past ${oneDay ? "it" : "the window's end"}.`;
  return `${started}${over ? "Was likely" : "Likely"} ${oneDay ? `around ${said(w.to)}` : `between ${said(w.from)} and ${said(w.to)}`}${likely}. ${where}`;
}
