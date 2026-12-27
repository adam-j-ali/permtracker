import type { CalendarEvent } from "./types";

export interface DayCount {
  total: number;
  /** One of them is late or due within a week. */
  urgent: boolean;
  /** All of them are recorded days that have passed. */
  done: boolean;
}

export const dayKey = (d: Date): string => d.toDateString();

/** How many entries fall on each day, for a month too narrow to name them. */
export function dayCounts(events: readonly CalendarEvent[]): ReadonlyMap<string, DayCount> {
  const days = new Map<string, DayCount>();
  for (const e of events) {
    const before = days.get(dayKey(e.start)) ?? { total: 0, urgent: false, done: true };
    days.set(dayKey(e.start), { total: before.total + 1, urgent: before.urgent || isUrgent(e), done: before.done && e.urgency === "done" });
  }
  return days;
}

/** Late, or due within a week. */
export const isUrgent = (e: CalendarEvent): boolean => e.urgency === "urgent" || e.urgency === "overdue";
