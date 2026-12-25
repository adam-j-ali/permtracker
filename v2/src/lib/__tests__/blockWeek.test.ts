import { describe, expect, it } from "vitest";

import { blockWeek, weekChange, weeksBegin, type TwoWeeksDoc } from "@/lib/uscisWeeks";

const doc: TwoWeeksDoc = { from: "2026-12-13", to: "2026-12-19", holidays: [], forms: {} };
const day = (d: string, n: number, held = n) => ({ day: d, n, held });

describe("a receipt block's week against the one before", () => {
  it("counts the same finished days as the rest of the site, and none still filling", () => {
    const got = blockWeek([day("2026-12-20", 500), day("2026-12-19", 60), day("2026-12-13", 40), day("2026-12-12", 30), day("2026-12-06", 20), day("2026-12-05", 900)], doc)!;
    expect(weeksBegin(doc)).toBe("2026-12-06");
    expect(got).toEqual({ approved: { now: 100, before: 50 }, every: true });
    expect(weekChange(got)).toBe("100% more than the 7 days before (50)");
  });

  it("leaves out cases our checks took in part way, so more checking never reads as more approvals", () => {
    expect(blockWeek([day("2026-12-15", 400, 80), day("2026-12-08", 80)], doc)).toEqual({ approved: { now: 80, before: 80 }, every: false });
  });

  it("compares nothing for a handful of cases, or before the weeks are counted", () => {
    expect(blockWeek([day("2026-12-15", 30), day("2026-12-08", 20)], doc)).toBeNull();
    expect(blockWeek([day("2026-12-15", 300)], null)).toBeNull();
  });
});
