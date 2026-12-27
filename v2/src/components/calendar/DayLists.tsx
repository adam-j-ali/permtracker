"use client";

import { addDays, eachDayOfInterval, format, isToday } from "date-fns";
import { Navigate, type NavigateAction, type View } from "react-big-calendar";

import { SPAN_DAYS, viewSpan } from "@/lib/calendar/viewSpan";
import { dayKey } from "@/lib/calendar/dayCounts";
import type { CalendarEvent as CalendarEntry } from "@/lib/calendar/types";
import { cn } from "@/lib/utils";
import { CalendarEvent } from "./CalendarEvent";

interface DayListsProps {
  date: Date;
  events: CalendarEntry[];
  onDrillDown: (date: Date, view: View) => void;
}

const shownDays = (view: View, on: Date) => {
  const { from, to } = viewSpan(view, on);
  return eachDayOfInterval({ start: from, end: addDays(to, -1) });
};

/** The calendar steps through a view of its own by these two. */
const step = (days: number) => (date: Date, action: NavigateAction) =>
  action === Navigate.PREVIOUS ? addDays(date, -days) : action === Navigate.NEXT ? addDays(date, days) : date;

function DayEntryList({ day, events }: { day: Date; events: CalendarEntry[] }) {
  return (
    <ul className="min-w-0 flex-1 space-y-1.5">
      {events
        .filter((e) => dayKey(e.start) === dayKey(day))
        .map((e) => (
          <li key={e.id} className="@container">
            <CalendarEvent event={e} />
          </li>
        ))}
    </ul>
  );
}

/** A week as seven lists: side by side on a wide screen, one under the other on a phone. A day's heading opens it. Every
 *  entry is a whole day, so there are no hours to draw. */
export function WeekLists({ date, events, onDrillDown }: DayListsProps) {
  return (
    <div className="grid border-t border-border md:grid-cols-7">
      {shownDays("week", date).map((day) => (
        <section
          key={dayKey(day)}
          className={cn("flex gap-3 border-b border-border p-1.5 md:min-h-40 md:flex-col md:gap-1 md:border-r md:last:border-r-0", isToday(day) && "bg-tint")}
        >
          <h3 className="w-16 shrink-0 md:w-full">
            <button
              type="button"
              onClick={() => onDrillDown(day, "day")}
              className={cn("min-h-11 w-full px-1 text-left text-sm font-semibold hover:bg-accent md:text-center", isToday(day) ? "text-primary-text" : "text-muted-foreground")}
            >
              {format(day, "EEE d")}
            </button>
          </h3>{" "}
          <DayEntryList day={day} events={events} />
        </section>
      ))}
    </div>
  );
}
WeekLists.navigate = step(SPAN_DAYS.week);
WeekLists.title = (date: Date) => {
  const days = shownDays("week", date);
  return `${format(days[0]!, "MMM d")} - ${format(days.at(-1)!, "MMM d, yyyy")}`;
};

/** One day's entries, each with its whole name. */
export function DayList({ date, events }: DayListsProps) {
  return (
    <div className="flex min-h-19 border-t border-border p-1.5">
      <DayEntryList day={date} events={events} />
    </div>
  );
}
DayList.navigate = step(SPAN_DAYS.day);
DayList.title = (date: Date) => format(date, "EEEE, MMMM d, yyyy");
