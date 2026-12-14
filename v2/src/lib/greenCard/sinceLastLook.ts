/**
 * What a figure on "Your green card" did since the person last looked: the people ahead, the share of their month
 * decided. The home works every figure out in the browser from public data and nothing about a case leaves it, so the
 * last day's reading stays in the browser too (useSinceLastLook keeps it in localStorage); this is the rule it follows.
 *
 * Two readings are kept: the day the person looks now, and the last day before it they looked. A second look the same
 * day still compares with that earlier day; a new day moves today's reading back.
 */

import { monthDay } from "@convex/lib/months";

export interface Look {
  /** YYYY-MM-DD, the reader's day. */
  day: string;
  values: Record<string, number>;
}

export interface Seen {
  last?: Look;
  today?: Look;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isLook = (l: unknown): l is Look =>
  !!l &&
  typeof l === "object" &&
  typeof (l as Look).day === "string" &&
  DAY.test((l as Look).day) &&
  !!(l as Look).values &&
  typeof (l as Look).values === "object";

/** The reading to compare with today (null on a first look), and what to keep for the next look. */
export function sinceLastLook(seen: Seen, today: string, values: Record<string, number>): { baseline: Look | null; next: Seen } {
  const kept = isLook(seen.today) && seen.today.day <= today ? seen.today : undefined;
  const earlier = isLook(seen.last) && seen.last.day < today ? seen.last : undefined;
  if (kept && kept.day === today) {
    return { baseline: earlier ?? null, next: { ...(earlier ? { last: earlier } : {}), today: { day: today, values } } };
  }
  if (kept) return { baseline: kept, next: { last: kept, today: { day: today, values } } };
  return { baseline: null, next: { today: { day: today, values } } };
}

/** Which way is good for each figure: fewer people ahead, more of the month decided. */
const GOOD_WHEN_DOWN: Record<string, boolean> = { ahead: true, decided: false };

export interface Moved {
  words: string;
  /** Whether the move is good for the person. */
  good: boolean;
  up: boolean;
}

/**
 * The move in words: "45 fewer since Dec 7", "Up 2 points since Dec 7". Null when the figure didn't move: nothing to
 * say, say nothing, so the figure shows as it is with no "no change" line under it.
 */
export function movedWords(key: string, now: number, before: number, day: string): Moved | null {
  const since = `since ${monthDay(day) ?? day}`;
  const diff = Math.round((now - before) * 10) / 10;
  if (diff === 0) return null;
  const up = diff > 0;
  const good = GOOD_WHEN_DOWN[key] ? !up : up;
  const n = Math.abs(diff).toLocaleString("en-US");
  if (key === "decided") return { words: `${up ? "Up" : "Down"} ${n} ${n === "1" ? "point" : "points"} ${since}`, good, up };
  return { words: `${n} ${up ? "more" : "fewer"} ${since}`, good, up };
}

/** A shown figure as a number: "1,234", the low end of "1,200 to 1,500", "61%"; null when it isn't one. */
export function readFigure(shown: string): number | null {
  const m = /^\s*([\d,.]+)/.exec(shown);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}
