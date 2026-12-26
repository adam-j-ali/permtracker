import { daysBetween } from "@convex/lib/time";

import { easternDay } from "@/lib/time";
import { isDolWorkday } from "@/lib/pulseStats";
import { dayName } from "@/lib/todaySoFar";

/** "yesterday (Wednesday, Dec 23)", or the day alone from two days back; a day DOL was closed says so. */
function said(date: string, today: string): string {
  const back = daysBetween(date, today);
  const open = isDolWorkday(date);
  const name = back === 0 ? `today${open ? " so far" : ""} (${dayName(date)})` : back === 1 ? `yesterday (${dayName(date)})` : dayName(date);
  return open ? name : `${name}, a day DOL ${back === 0 ? "is" : "was"} closed`;
}

/**
 * DOL's queue as the assistant reads it: each day's decisions carry the day in words, first. The list starts on the
 * newest day with a decision, usually yesterday, and handed only dates the assistant took that row for today and gave
 * the day before's count as yesterday's. The queue's own `closedToday` says when DOL is closed.
 */
export function withDaysSaid(queue: Record<string, unknown>, now: number): Record<string, unknown> {
  const perm = queue.perm as { decidedByDay?: { date: string }[] | null } | undefined;
  if (!perm?.decidedByDay) return queue;
  const today = easternDay(now);
  return { ...queue, perm: { ...perm, decidedByDay: perm.decidedByDay.map((d) => ({ day: said(d.date, today), ...d })) } };
}
