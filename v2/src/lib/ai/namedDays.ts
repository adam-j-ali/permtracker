import { daysBetween } from "@convex/lib/time";

import { easternDay } from "@/lib/time";
import { dayName } from "@/lib/todaySoFar";

/** "yesterday (Wednesday, Dec 23)", or the day alone from two days back. */
function said(date: string, today: string): string {
  const back = daysBetween(date, today);
  if (back === 0) return `today so far (${dayName(date)})`;
  return back === 1 ? `yesterday (${dayName(date)})` : dayName(date);
}

/**
 * DOL's queue as the assistant reads it: each day's decisions carry the day in words, first. The list starts on the
 * newest day with a decision, usually yesterday, and handed only dates the assistant took that row for today and gave
 * the day before's count as yesterday's.
 */
export function withDaysSaid(queue: Record<string, unknown>, now: number): Record<string, unknown> {
  const perm = queue.perm as { decidedByDay?: { date: string }[] | null } | undefined;
  if (!perm?.decidedByDay) return queue;
  const today = easternDay(now);
  return { ...queue, perm: { ...perm, decidedByDay: perm.decidedByDay.map((d) => ({ day: said(d.date, today), ...d })) } };
}
