import "server-only";

import { cache } from "react";

import { dolDayBounds, dolDayOf } from "@/lib/dolDay";
import { isDolWorkday } from "@/lib/pulseStats";
import { tallyDay, type TodaySoFar } from "@/lib/todaySoFar";
import { dayFromNumber, dayNumber } from "@/lib/time";

import { getPermDayMoves } from "./changes";
import { getLatestCheck } from "./sweepCoverage";

/**
 * Today's PERM decisions so far and the last whole working day, read once per render (src/lib/todaySoFar.ts says
 * why there is one reading). Every surface that prints today's count calls this and nothing else: the homepage's
 * figures, the PERM board's strip and its today section, the month pages and the daily pages.
 *
 * Two grouped reads of perm_case_events, each bounded to one DOL day on its indexed timestamp, and the newest read's
 * time (perm_docs['latest_check'], stamped by every pass, the 15-minute daytime pass included). A failed read throws,
 * so a page keeps its last good render instead of printing a quiet day.
 */

/** How far back the last whole working day is looked for: past the longest run of closed days (a holiday weekend). */
const LOOKBACK_DAYS = 10;

const before = (day: string, n: number) => dayFromNumber(dayNumber(day) - n);

/** DOL's newest working day before `day`. */
export function lastWorkdayBefore(day: string): string | null {
  for (let i = 1; i <= LOOKBACK_DAYS; i++) {
    const d = before(day, i);
    if (isDolWorkday(d)) return d;
  }
  return null;
}

export const getTodaySoFar = cache(async (now: number = Date.now()): Promise<TodaySoFar> => {
  const day = dolDayOf(now);
  const lastDay = lastWorkdayBefore(day);
  const [asOf, todayMoves, lastMoves] = await Promise.all([
    getLatestCheck(),
    getPermDayMoves(day),
    lastDay ? getPermDayMoves(lastDay) : Promise.resolve(null),
  ]);
  // A reading from before the day began holds none of it: say nothing for today rather than print a zero.
  const start = dolDayBounds(day)?.lo ?? Number.POSITIVE_INFINITY;
  const readToday = asOf !== null && asOf >= start;
  return {
    now,
    day,
    asOf,
    today: readToday && todayMoves ? tallyDay(day, todayMoves) : null,
    last: lastDay && lastMoves ? tallyDay(lastDay, lastMoves) : null,
  };
});
