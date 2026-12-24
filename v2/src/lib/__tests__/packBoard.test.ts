import { describe, expect, it } from "vitest";

import { packBars, packMonthDays, unpackBars, unpackMonthDays, type Bars } from "@/lib/packBoard";
import { packRows, unpackRows } from "@/lib/packRows";

const bar = (key: string, more: object) => ({
  key,
  label: "Jan 2025",
  certified: 0,
  denied: 0,
  withdrawn: 0,
  decided: 13451,
  waiting: 0,
  total: 13451,
  current: false,
  front: false,
  href: null,
  previous: { label: "Dec 2024", total: 8263 },
  lastYear: null,
  through: null,
  ...more,
});

describe("packed board props", () => {
  it("gives the bars back as they were, nulls and absent fields included", () => {
    const rows = [bar("2025-01-01", {}), bar("2025-02-01", { gap: true, uncounted: ["Oct 2025"], href: "/perm-queue/2025-02", previous: null })];
    const bars = { filed: { month: rows, quarter: [], fy: rows }, decided: { month: [], quarter: rows, fy: [] } } as unknown as Bars;
    expect(unpackBars(packBars(bars))).toEqual(bars);
  });

  it("gives the months and their days back as they were", () => {
    const months = [
      { key: "2026-01", label: "January 2026", days: [{ date: "2026-01-01", filed: 7104, waiting: 1, decided: 7103 }, { date: "2026-01-02", filed: 0, waiting: 0, decided: 0 }] },
      { key: "2026-02", label: "February 2026", days: [], outcomes: [{ label: "Certified", n: 4 }] },
    ];
    expect(unpackMonthDays(packMonthDays(months))).toStrictEqual(months);
  });

  it("gives a chart's hover points back as they were", () => {
    const points = [
      { x: 64, y: 182.7, label: "Week of Oct 7, 2024", value: "445 decisions" },
      { x: 66.2, y: 185.9, label: "Week of Oct 14, 2024", value: "407 decisions", detail: "so far" },
    ];
    expect(unpackRows(packRows(points))).toStrictEqual(points);
  });
});
