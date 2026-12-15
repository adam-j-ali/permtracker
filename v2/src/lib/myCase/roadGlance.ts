/**
 * A road read at a glance, for the waiting side's cases view and timeline: the step the person is at, how long since
 * it began, the newest thing that happened, the next date ahead and the step after this one. One reading for both
 * pages, over any road whose steps carry a state and their dated events (the one road, caseRoadView, or the timeline's
 * path). Pure: the only "today" is the one it's given, and every day is an ISO string.
 */
import { daysBetween } from "@convex/lib/time";
import { stepAt } from "@convex/lib/road/caseRoadView";

export type GlanceState = "done" | "now" | "ahead" | "stopped";

export interface GlanceEvent {
  label: string;
  date: string;
}

export interface GlanceStep {
  /** The one road's step id (caseRoadView), when the road is one: it says which of several under way the road is at. */
  id?: string;
  name: string;
  state: GlanceState;
  events: readonly GlanceEvent[];
}

/** One dated event, with the step it belongs to. */
export interface GlanceMoment extends GlanceEvent {
  step: string;
}

export interface RoadGlance {
  /** The step the person is at (stepAt), or where the road stopped; null once every step is done. */
  here: { index: number; name: string; state: "now" | "stopped" } | null;
  /** Steps on the road, and how many are done. */
  total: number;
  done: number;
  finished: boolean;
  /**
   * When the step they're at began: its own first date, or, for a step with no date of its own (the wait in line),
   * the last date before it. Once every step is done, the last date on the road. `days` counts to today.
   */
  since: (GlanceMoment & { days: number; own: boolean }) | null;
  /** The newest date on or before today. */
  latest: GlanceMoment | null;
  /** The nearest date after today (an interview, a status that ends), with the days until it. */
  comingUp: (GlanceMoment & { inDays: number }) | null;
  /** The first step ahead after the one they're at. */
  next: string | null;
  /** The road's first date, and the days from it to today. */
  first: GlanceMoment | null;
  onRoadDays: number | null;
}

const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d);

export function roadGlance(steps: readonly GlanceStep[], today: string): RoadGlance {
  const moments = (from: number, to: number): GlanceMoment[] =>
    steps
      .slice(from, to)
      .flatMap((s) => s.events.filter((e) => isDay(e.date)).map((e) => ({ label: e.label, date: e.date, step: s.name })))
      .sort((a, b) => a.date.localeCompare(b.date));
  const all = moments(0, steps.length);
  const past = all.filter((m) => m.date <= today);
  const future = all.filter((m) => m.date > today);

  // Where a road stopped, else the step it's at: the furthest of several under way on a green card road (stepAt).
  const stopped = steps.findIndex((s) => s.state === "stopped");
  const nowStep = stepAt(steps);
  const at = stopped >= 0 ? stopped : nowStep ? steps.indexOf(nowStep) : -1;
  const hereStep = at >= 0 ? steps[at]! : null;
  const done = steps.filter((s) => s.state === "done").length;
  const finished = steps.length > 0 && done === steps.length;

  let since: RoadGlance["since"] = null;
  if (hereStep) {
    const own = moments(at, at + 1).filter((m) => m.date <= today);
    // A stop is dated by its own last date (the denial); a step under way by its first (the filing).
    const pick = hereStep.state === "stopped" ? own.at(-1) : own[0];
    const before = moments(0, at).filter((m) => m.date <= today).at(-1);
    const m = pick ?? before;
    if (m) since = { ...m, days: daysBetween(m.date, today), own: !!pick };
  } else if (finished && past.length > 0) {
    const m = past.at(-1)!;
    since = { ...m, days: daysBetween(m.date, today), own: true };
  }

  const next = hereStep && hereStep.state === "now" ? (steps.slice(at + 1).find((s) => s.state === "ahead")?.name ?? null) : null;
  const firstPast = past[0] ?? null;
  const soon = future[0] ?? null;
  return {
    here: hereStep ? { index: at, name: hereStep.name, state: hereStep.state as "now" | "stopped" } : null,
    total: steps.length,
    done,
    finished,
    since,
    latest: past.at(-1) ?? null,
    comingUp: soon ? { ...soon, inDays: daysBetween(today, soon.date) } : null,
    next,
    first: firstPast,
    onRoadDays: firstPast ? daysBetween(firstPast.date, today) : null,
  };
}

/** "1 day" or "1,234 days": the unit agrees with its count. */
export function dayCount(n: number): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;
}
