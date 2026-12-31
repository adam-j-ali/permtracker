"use client";

/**
 * `ColumnChart` drawn by the client, for a long page with many of them: the page's data then carries each chart's
 * columns once, never every column's markup a second time. A function can't cross from the server, so `format` and
 * `onPick` stay with the server-drawn chart.
 */
import type { ComponentProps } from "react";

import { ColumnChart } from "@/components/numbers/ColumnChart";

export function ColumnChartClient(props: Omit<ComponentProps<typeof ColumnChart>, "format" | "onPick">) {
  return <ColumnChart {...props} />;
}
