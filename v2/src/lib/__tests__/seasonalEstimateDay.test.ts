import { describe, expect, it } from "vitest";

import { estimateDay } from "@/lib/seasonalTiming";

/** Which day an estimate counts from; the choice is measured by scripts/backtest_seasonal.py --filing-days. */
describe("estimateDay", () => {
  const evening = "2026-12-03T01:30:00.5Z";

  it("counts an H-2B application from the day DOL prints, which its test favours", () => {
    expect(estimateDay("H-400-26337-000101", evening, "2026-12-02")).toBe("2026-12-03");
    expect(estimateDay("H-400-26337-000101", null, "2026-12-02")).toBe("2026-12-02");
  });

  it("counts the other forms from the filing day", () => {
    for (const n of ["H-300-26300-000101", "C-500-26337-000101", "JO-A-300-26337-000101"]) {
      expect(estimateDay(n, evening, "2026-12-02")).toBe("2026-12-02");
    }
  });

  it("gives no day when there's none to count from", () => {
    expect(estimateDay("H-300-26300-000101", null, null)).toBeNull();
  });
});
