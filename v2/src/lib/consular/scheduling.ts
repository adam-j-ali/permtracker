import { monthDay, monthIndex } from "@convex/lib/months";

import type { FigureTrend } from "@/components/data/FigureRow";

/**
 * Reading State's IV Scheduling Status Tool (scripts/ingest_iv_scheduling.py). Each cell is the
 * month of documentarily complete cases NVC is scheduling interviews for at a post. That's NVC's
 * paperwork queue: a post showing the update's own month has no backlog on paper, and it says
 * nothing about whether the post is holding interviews.
 */

/** State's IV Scheduling Status Tool. */
export const IV_TOOL_URL = "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/iv-wait-times.html";

export type IvCategory = "employment" | "family" | "immediate";
export const IV_CATEGORIES: readonly IvCategory[] = ["employment", "family", "immediate"];
export const IV_CATEGORY_LABEL: Record<IvCategory, string> = {
  employment: "Employment",
  family: "Family preference",
  immediate: "Immediate relative",
};

export interface IvCell {
  /** As State printed it ("Mar-2023", "N/A"). */
  printed: string;
  /** YYYY-MM, or null where State shows none. */
  month: string | null;
}

/** Whole months between the scheduled month and the month of State's update; 0 means caught up. */
export function monthsBehind(cell: IvCell | null | undefined, asOf: string): number | null {
  if (!cell?.month) return null;
  return Math.max(0, monthIndex(asOf.slice(0, 7)) - monthIndex(cell.month));
}

/** "Caught up", "14 months", "2.5 years", "Not shown": how long the cases a cell names have waited, in words. */
export function waitedLabel(cell: IvCell | null | undefined, asOf: string): string {
  const n = monthsBehind(cell, asOf);
  if (n === null) return "Not shown";
  if (n === 0) return "Caught up";
  if (n < 24) return `${n} month${n === 1 ? "" : "s"}`;
  const years = n / 12;
  return `${Number.isInteger(years) ? years : years.toFixed(1)} years`;
}

/** The same as a place in the line: "Caught up", "14 months back", "Not shown". */
export function behindLabel(cell: IvCell | null | undefined, asOf: string): string {
  const waited = waitedLabel(cell, asOf);
  return monthsBehind(cell, asOf) ? `${waited} back` : waited;
}

/**
 * How far the month a post is scheduling moved between State's two newest updates (`history` oldest first): forward is
 * good for a person waiting, and it does go back. Null until two updates in a row show a month.
 */
export function movedSinceUpdate(history: readonly { asOf: string; cells: Record<IvCategory, IvCell> }[], category: IvCategory): FigureTrend | null {
  const now = history[history.length - 1];
  const before = history[history.length - 2];
  const [to, from] = [now?.cells[category]?.month, before?.cells[category]?.month];
  if (!before || !to || !from) return null;
  const n = monthIndex(to) - monthIndex(from);
  const since = `since ${monthDay(before.asOf)}`;
  if (n === 0) return { text: `No movement ${since}`, dir: "level", tone: "neutral" };
  const months = `${Math.abs(n)} ${Math.abs(n) === 1 ? "month" : "months"}`;
  return n > 0 ? { text: `Moved forward ${months} ${since}`, dir: "up", tone: "good" } : { text: `Slipped back ${months} ${since}`, dir: "down", tone: "bad" };
}

/** A post's page address and name: one rule, shared with Convex (convex/lib/consularReport.ts). */
export { postName, postSlug } from "@convex/lib/consularReport";

/** One post's scheduled month in one category at one State update, as iv_scheduling stores it. */
export interface SchedulingRow {
  as_of: string;
  post_key: string;
  category: string;
  month: string | null;
}

/**
 * At State's newest update, how many posts the tool lists and how many are scheduling employment cases in that
 * update's own month (monthsBehind 0): the "caught up" figure. Null before the first update, or when it lists none.
 */
export function caughtUpNow(index: {
  asOf: string | null;
  posts: readonly { now: Record<IvCategory, IvCell> | null }[];
}): { asOf: string; caughtUp: number; listed: number } | null {
  const asOf = index.asOf;
  if (!asOf) return null;
  const listed = index.posts.filter((p) => p.now);
  if (listed.length === 0) return null;
  const caughtUp = listed.filter((p) => monthsBehind(p.now?.employment, asOf) === 0).length;
  return { asOf, caughtUp, listed: listed.length };
}

/**
 * At each State update, how many posts the tool listed and how many were scheduling employment cases in that
 * update's own month (monthsBehind 0, the rule behind today's "caught up" figure), oldest update first.
 */
export function caughtUpByReading(rows: readonly SchedulingRow[]): { asOf: string; caughtUp: number; listed: number }[] {
  const by = new Map<string, { posts: Set<string>; caught: Set<string> }>();
  for (const r of rows) {
    let e = by.get(r.as_of);
    if (!e) {
      e = { posts: new Set(), caught: new Set() };
      by.set(r.as_of, e);
    }
    e.posts.add(r.post_key);
    if (r.category === "employment" && monthsBehind({ printed: "", month: r.month }, r.as_of) === 0) e.caught.add(r.post_key);
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([asOf, e]) => ({ asOf, caughtUp: e.caught.size, listed: e.posts.size }));
}

/** At State's newest update, how many posts moved forward and how many back since the one before, by category. */
export interface SchedulingMoves {
  asOf: string;
  moved: Record<IvCategory, { forward: number; back: number }>;
}

/** Those counts from the two newest updates' rows (`movedSinceUpdate` judges each post); null before two updates. */
export function schedulingMoves(rows: readonly SchedulingRow[]): SchedulingMoves | null {
  const days = [...new Set(rows.map((r) => r.as_of))].sort();
  const asOf = days[days.length - 1];
  if (!asOf || days.length < 2) return null;
  const posts = new Map<string, Map<string, Record<IvCategory, IvCell>>>();
  for (const r of rows) {
    const byDay = posts.get(r.post_key) ?? new Map<string, Record<IvCategory, IvCell>>();
    posts.set(r.post_key, byDay);
    const cells = byDay.get(r.as_of) ?? ({} as Record<IvCategory, IvCell>);
    byDay.set(r.as_of, cells);
    cells[r.category as IvCategory] = { printed: "", month: r.month };
  }
  const moved = Object.fromEntries(IV_CATEGORIES.map((c) => [c, { forward: 0, back: 0 }])) as SchedulingMoves["moved"];
  for (const byDay of posts.values()) {
    const history = days.slice(-2).map((day) => ({ asOf: day, cells: byDay.get(day) ?? ({} as Record<IvCategory, IvCell>) }));
    for (const c of IV_CATEGORIES) {
      const dir = history.every((h) => h.cells[c]) ? movedSinceUpdate(history, c)?.dir : undefined;
      if (dir === "up") moved[c].forward++;
      else if (dir === "down") moved[c].back++;
    }
  }
  return { asOf, moved };
}
