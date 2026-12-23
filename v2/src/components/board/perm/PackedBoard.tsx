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
import { packRows, unpackRows, type PackedRows } from "@/lib/packRows";

type Bars = Parameters<typeof MonthBars>[0]["bars"];
type PickerProps = Parameters<typeof QueueDayPicker>[0];
type Today = PickerProps["today"];

export type PackedBars = Record<string, Record<string, PackedRows>>;

export function packBars(bars: Bars): PackedBars {
  return Object.fromEntries(
    Object.entries(bars).map(([lens, grains]) => [lens, Object.fromEntries(Object.entries(grains).map(([grain, rows]) => [grain, packRows(rows)]))]),
  );
}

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

export type PackedToday = Omit<Today, "months"> & { months: (Omit<BacklogMonth, "statuses"> & { statuses: PackedRows })[] };

export const packToday = (today: Today): PackedToday => ({
  ...today,
  months: today.months.map((m) => ({ ...m, statuses: packRows(m.statuses) })),
});

export function PackedQueueDayPicker({ days, today }: { days: PickerProps["days"]; today: PackedToday }) {
  const whole = useMemo(
    () => ({ ...today, months: today.months.map((m) => ({ ...m, statuses: unpackRows<BacklogMonth["statuses"][number]>(m.statuses) })) }),
    [today],
  );
  return <QueueDayPicker days={days} today={whole} />;
}
