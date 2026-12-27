import { addDays, addMonths, startOfDay, startOfMonth, startOfWeek } from "date-fns";
import type { View } from "react-big-calendar";

export const SPAN_DAYS = { week: 7, day: 1 } as const;

/** The days a view shows, from the first up to the day after the last. A month is its own days, without the neighbours'
 *  that fill its first and last weeks. */
export function viewSpan(view: View, on: Date): { from: Date; to: Date } {
  if (view === "month") {
    const from = startOfMonth(on);
    return { from, to: addMonths(from, 1) };
  }
  const from = view === "week" ? startOfWeek(on) : startOfDay(on);
  return { from, to: addDays(from, view === "week" ? SPAN_DAYS.week : SPAN_DAYS.day) };
}
