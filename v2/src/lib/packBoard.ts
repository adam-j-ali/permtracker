/**
 * The PERM board's bars and day wall packed for its client parts (src/lib/packRows.ts). A plain module: the server's
 * page calls these, and it can't call a function a client file exports.
 */

import type { MonthBars } from "@/components/board/MonthBars";
import type { QueueDayPicker } from "@/components/queue/QueueDayPicker";
import type { BacklogMonth } from "@/lib/backlogMonths";
import { packRows, type PackedRows } from "@/lib/packRows";

export type Bars = Parameters<typeof MonthBars>[0]["bars"];
export type PickerProps = Parameters<typeof QueueDayPicker>[0];
type Today = PickerProps["today"];

export type PackedBars = Record<string, Record<string, PackedRows>>;

export type PackedToday = Omit<Today, "months"> & { months: (Omit<BacklogMonth, "statuses"> & { statuses: PackedRows })[] };

export function packBars(bars: Bars): PackedBars {
  return Object.fromEntries(
    Object.entries(bars).map(([lens, grains]) => [lens, Object.fromEntries(Object.entries(grains).map(([grain, rows]) => [grain, packRows(rows)]))]),
  );
}

export const packToday = (today: Today): PackedToday => ({
  ...today,
  months: today.months.map((m) => ({ ...m, statuses: packRows(m.statuses) })),
});
