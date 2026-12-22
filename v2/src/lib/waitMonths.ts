/**
 * The all-employers wait by decision month (perm_docs 'recent_decision_wait', `waitMonths`): one month, the last 2 or
 * 3, or all of them, each with its median from the months' days added together and its stored sponsor lists.
 */

import { addDays, type DayCounts } from "@/lib/employerMonths";
import { timeFrameKey, type TimeFrame } from "@/lib/timeFrame";
import { summariseDays } from "@/lib/waitSummary";
import { monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";

export interface RankedWait {
  slug: string;
  name: string;
  n: number;
  p50: number;
}

export interface WaitLists {
  employersRanked: number;
  fastest: RankedWait[];
  slowest: RankedWait[];
}

export interface WaitMonths {
  newest: string;
  days: Record<string, DayCounts>;
  spans: Record<string, WaitLists>;
}

/** The picks the stored lists cover, in the order offered: the last 2 and 3, all, then each month, newest first. */
export function waitChoices(m: WaitMonths): { value: string; label: string }[] {
  const months = Object.keys(m.days).sort();
  const first = months[0];
  if (!first) return [];
  return [
    { value: "2", label: "Last 2 months" },
    { value: "3", label: "Last 3 months" },
    { value: "all", label: `Since ${monthYear(first) ?? first}` },
    ...[...months].reverse().map((month) => ({ value: month, label: monthYear(month) ?? month })),
  ].filter((c) => m.spans[c.value]?.fastest.length && m.spans[c.value]?.slowest.length);
}

/** One pick's figures, or null where nothing is stored for it. */
export function waitSpan(m: WaitMonths, pick: TimeFrame | null) {
  if (!pick) return null;
  const key = timeFrameKey(pick);
  const lists = m.spans[key];
  if (!lists) return null;
  const inside =
    pick.kind === "month"
      ? [pick.month]
      : pick.kind === "last"
        ? Array.from({ length: pick.months }, (_, i) => monthFromIndex(monthIndex(m.newest) - i))
        : Object.keys(m.days);
  const { n, p50 } = summariseDays(addDays(inside.map((month) => m.days[month] ?? {})));
  return { key, n, p50, ...lists };
}
