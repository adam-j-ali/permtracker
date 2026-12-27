"use client";

import { useContext } from "react";
import type { DateHeaderProps, ShowMoreProps } from "react-big-calendar";
import { CheckIcon, WarningIcon } from "@phosphor-icons/react/ssr";

import { dayKey, type DayCount } from "@/lib/calendar/dayCounts";
import { cn } from "@/lib/utils";
import { CalendarDayCountsContext, CalendarOpenDayContext } from "./calendar-view-context";

const said = ({ total, urgent, done }: DayCount) =>
  `${total} ${total === 1 ? "entry" : "entries"}${urgent ? ", late or due within a week" : done ? ", past" : ""}`;

/** How many entries a day has: red with a warning sign when one is late or due within a week, a tick when all are past. */
function DayEntries({ count }: { count: DayCount }) {
  const Mark = count.urgent ? WarningIcon : count.done ? CheckIcon : null;
  return (
    <span
      className={cn(
        "inline-flex min-w-9 items-center justify-center gap-0.5 border px-1 text-sm font-bold tabular-nums",
        count.urgent ? "border-black bg-data-bad text-black" : count.done ? "border-transparent text-muted-foreground" : "border-foreground bg-card text-foreground",
      )}
    >
      {Mark ? <Mark weight="bold" aria-hidden="true" className="size-3.5" /> : null}
      <span aria-hidden="true">{count.total}</span>{" "}
      <span className="sr-only">{said(count)}</span>
    </span>
  );
}

/** A day of the month on a phone, whose square can't hold a name: its date over its count. A tap opens the day. */
export function PhoneMonthDay({ date, label, onDrillDown }: DateHeaderProps) {
  const count = useContext(CalendarDayCountsContext).get(dayKey(date));
  return (
    <button type="button" onClick={onDrillDown} className="flex min-h-19 w-full flex-col items-center gap-1.5 pt-1.5">
      <span aria-hidden="true">{label}</span>{" "}
      <span className="sr-only">{date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}</span>{" "}
      {count ? <DayEntries count={count} /> : null}
    </button>
  );
}

/** The entries a day's square has no room for: a tap opens the day, which lists them all. A cell, like the entries above
 *  it, because the month is a table to a screen reader. */
export function MoreEntries({ slotDate, count }: ShowMoreProps) {
  const openDay = useContext(CalendarOpenDayContext);
  return (
    <div role="cell">
      <button type="button" className="rbc-show-more" onClick={() => openDay(slotDate)}>
        {`+${count} more`}
      </button>
    </div>
  );
}
