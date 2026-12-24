"use client";

/**
 * The boards' heaviest client parts, handed their rows packed (src/lib/packRows.ts): written out, the field names of
 * every bar, day and status travelled with the page's data, and /perm-queue and /seasonal-cases were near their weight
 * budget.
 */

import { useMemo } from "react";

import { MonthBars, type MonthBarsProps } from "@/components/board/MonthBars";
import { MonthDays, type MonthDaysProps } from "@/components/board/MonthDays";
import { QueueDayPicker } from "@/components/queue/QueueDayPicker";
import type { BacklogMonth } from "@/lib/backlogMonths";
import { unpackBars, unpackMonthDays, type PackedBars, type PackedMonth, type PackedToday, type PickerProps } from "@/lib/packBoard";
import { unpackRows } from "@/lib/packRows";

export function PackedMonthBars({ packed, ...rest }: { packed: PackedBars } & Pick<MonthBarsProps, "scheme" | "initialCompare">) {
  const bars = useMemo(() => unpackBars(packed), [packed]);
  return <MonthBars bars={bars} {...rest} />;
}

export function PackedMonthDays({ packed, ...rest }: { packed: PackedMonth[] } & Omit<MonthDaysProps, "months">) {
  const months = useMemo(() => unpackMonthDays(packed), [packed]);
  return <MonthDays months={months} {...rest} />;
}

export function PackedQueueDayPicker({ days, today }: { days: PickerProps["days"]; today: PackedToday }) {
  const whole = useMemo(
    () => ({ ...today, months: today.months.map((m) => ({ ...m, statuses: unpackRows<BacklogMonth["statuses"][number]>(m.statuses) })) }),
    [today],
  );
  return <QueueDayPicker days={days} today={whole} />;
}
