import { daysBetween } from "@convex/lib/time";

import { easternDay } from "@/lib/time";
import { isDolWorkday } from "@/lib/pulseStats";
import { closedLine, dayName } from "@/lib/todaySoFar";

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
 * the day before's count as yesterday's. On a day DOL is closed one sentence says so (`today`), so no decisions, or a
 * few, never read as a stall.
 */
export function withDaysSaid(queue: Record<string, unknown>, now: number): Record<string, unknown> {
  const perm = queue.perm as { decidedByDay?: { date: string; total?: number }[] | null } | undefined;
  if (!perm?.decidedByDay) return queue;
  const today = easternDay(now);
  const closed = closedLine(today, perm.decidedByDay.find((d) => d.date === today)?.total ?? 0, now);
  return { ...queue, perm: { ...perm, ...(closed ? { today: closed } : {}), decidedByDay: perm.decidedByDay.map((d) => ({ day: said(d.date, today), ...d })) } };
}
