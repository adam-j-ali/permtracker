"use client";

import { createContext } from "react";
import type { DayCount } from "@/lib/calendar/dayCounts";

/**
 * Lets the calendar's own toolbar offer "List" beside Month, Week and Day, so
 * the switch between the grid and the list lives in one control instead of a
 * separate row above the calendar. Null outside a CalendarView.
 */
export const CalendarListToggleContext = createContext<(() => void) | null>(null);

/** How many entries each day has, for a phone's month (MonthDay.tsx), keyed by dayKey. */
export const CalendarDayCountsContext = createContext<ReadonlyMap<string, DayCount>>(new Map());

/** Opens a day on the grid, for a square with more entries than it can hold (MonthDay.tsx). */
export const CalendarOpenDayContext = createContext<(day: Date) => void>(() => {});
