/**
 * The step a case is at, drawn as a bar against today: from the day the step started to the end of its likely window,
 * the window shaded, its likeliest day marked where the estimate has one, and today as a line. The home's hero and the
 * case page draw the same bar (src/components/data/WindowBar.tsx); the words beside it are the estimate's own line.
 */
import { daysBetween } from "@/lib/time";
import { shortDate } from "@convex/lib/months";

/** A step's likely window: days are "YYYY-MM-DD". */
export interface StepWindow {
  /** The day the step started (its filing), when the case holds it. */
  started: string | null;
  /** What happened that day, when it wasn't a filing ("Sent"). */
  startedAs?: string;
  from: string;
  to: string;
  /** The likeliest day, when the estimate gives one (DOL's PERM estimate does; USCIS's posted spans don't). */
  likely: string | null;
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
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Lays a window out along a bar that runs from the step's start (or the window, or today, whichever comes first) to the
 * window's end (or today, when the window has passed). Null for a window that isn't one: missing or reversed days.
 */
export function windowPicture(w: StepWindow, today: string): WindowPicture | null {
  if (!ISO.test(w.from) || !ISO.test(w.to) || !ISO.test(today) || w.to < w.from) return null;
  const started = w.started && ISO.test(w.started) && w.started <= w.from ? w.started : null;
  const first = [started ?? w.from, w.from, today].sort()[0]!;
  const last = [w.to, today].sort()[1]!;
  const span = Math.max(1, daysBetween(first, last));
  const at = (d: string) => Math.min(100, Math.max(0, (daysBetween(first, d) / span) * 100));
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
  };
}

/** The likeliest day's label under its tick: once the day has come and gone, it says so. */
export function likelyLabel(likely: string, today: string): string {
  return `${likely < today ? "Was likeliest" : "Likely"} ${shortDate(likely) ?? likely}`;
}

/** The bar in words, for a screen reader and the bar's own label. */
export function windowWords(w: StepWindow, pic: WindowPicture, today: string): string {
  const day = (d: string) => shortDate(d) ?? d;
  const started = w.started ? `Started ${day(w.started)}. ` : "";
  const over = pic.where === "past";
  const likely = w.likely ? `, most likely around ${day(w.likely)}` : "";
  const where =
    pic.where === "before"
      ? `Today, ${day(today)}, is ${daysBetween(today, w.from).toLocaleString("en-US")} days before the window opens.`
      : pic.where === "inside"
        ? `Today, ${day(today)}, is inside the window.`
        : `Today, ${day(today)}, is ${daysBetween(w.to, today).toLocaleString("en-US")} days past the window's end.`;
  return `${started}${over ? "Was likely" : "Likely"} between ${day(w.from)} and ${day(w.to)}${likely}. ${where}`;
}
