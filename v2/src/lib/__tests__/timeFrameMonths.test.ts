import { describe, expect, it } from "vitest";

import { monthSpanWords, parseTimeFrame, timeFrameMonths } from "@/lib/timeFrame";

const span = (key: string) => timeFrameMonths(parseTimeFrame(key)!, "2026-09", "2024-01");

describe("a time frame over figures held by the month", () => {
  it("takes the last N as the N newest months held", () => {
    expect(span("1")).toEqual({ from: "2026-09", to: "2026-09" });
    expect(span("12")).toEqual({ from: "2025-10", to: "2026-09" });
  });

  it("counts every month a day range touches, and nothing outside what's held", () => {
    expect(span("2026-02-15..2026-03-01")).toEqual({ from: "2026-02", to: "2026-03" });
    expect(span("2023-01-01..2027-01-31")).toEqual({ from: "2024-01", to: "2026-09" });
    expect(span("all")).toEqual({ from: "2024-01", to: "2026-09" });
    expect(span("2025-05")).toEqual({ from: "2025-05", to: "2025-05" });
  });

  it("names the months covered", () => {
    expect(monthSpanWords({ from: "2026-09", to: "2026-09" })).toBe("in September 2026");
    expect(monthSpanWords({ from: "2025-10", to: "2026-09" })).toBe("from October 2025 to September 2026");
  });
});
