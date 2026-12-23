"use client";

/**
 * The PERM board's two heaviest client parts, handed their rows packed (src/lib/packRows.ts): written out, the field
 * names of every bar and status travelled with the page's data, and /perm-queue was near its weight budget.
 */

import { useMemo } from "react";

import { MonthBars } from "@/components/board/MonthBars";
import { QueueDayPicker } from "@/components/queue/QueueDayPicker";
import type { BacklogMonth } from "@/lib/backlogMonths";
import type { BoardBar } from "@/lib/boardMonths";
import type { Bars, PackedBars, PackedToday, PickerProps } from "@/lib/packBoard";
import { unpackRows } from "@/lib/packRows";

export function PackedMonthBars({ packed }: { packed: PackedBars }) {
  const bars = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(packed).map(([lens, grains]) => [lens, Object.fromEntries(Object.entries(grains).map(([grain, rows]) => [grain, unpackRows<BoardBar>(rows)]))]),
      ) as unknown as Bars,
    [packed],
  );
  return <MonthBars bars={bars} />;
}

export function PackedQueueDayPicker({ days, today }: { days: PickerProps["days"]; today: PackedToday }) {
  const whole = useMemo(
    () => ({ ...today, months: today.months.map((m) => ({ ...m, statuses: unpackRows<BacklogMonth["statuses"][number]>(m.statuses) })) }),
    [today],
  );
  return <QueueDayPicker days={days} today={whole} />;
}
