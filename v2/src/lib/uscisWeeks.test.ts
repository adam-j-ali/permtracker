import { describe, expect, it } from "vitest";

import { weekChange, weekHolidays, weekPair, weekSentence, type TwoWeeksDoc } from "./uscisWeeks";

const week = (n: number, denied = 0): [number, number][] => Array.from({ length: 7 }, () => [n, denied]);
const doc: TwoWeeksDoc = {
  from: "2026-12-15",
  to: "2026-12-21",
  holidays: [],
  forms: { "": { now: week(1000), before: week(900) }, "I-485": { now: week(80, 5), before: week(100, 4) }, "I-102": { now: week(2), before: week(3) } },
};

describe("this week against last", () => {
  it("sets each day beside the same weekday a week earlier", () => {
    const got = weekPair(doc, "I-485")!;
    expect(got.days[0]).toEqual({ day: "2026-12-15", dayBefore: "2026-12-08", now: 80, before: 100 });
    expect([got.approved, got.denied]).toEqual([{ now: 560, before: 700 }, { now: 35, before: 28 }]);
    expect(weekSentence(got, "December 21, 2026")).toBe(
      "In the 7 days to December 21, 2026, the receipts we check showed 560 I-485s approved, 20% fewer than the 7 days before (700).",
    );
  });

  it("compares nothing on a handful of cases, or without the count", () => {
    expect(weekPair(doc, "I-102")).toBeNull();
    expect(weekPair(doc, "I-90")).toBeNull();
    expect(weekPair(null, null)).toBeNull();
  });

  it("calls a change smaller than our own checking varies about the same", () => {
    const at = (now: number, before: number) => weekChange({ approved: { now, before } });
    expect(at(1090, 1000)).toBe("about the same as the 7 days before (1,000)");
    expect(at(1100, 1000)).toBe("10% more than the 7 days before (1,000)");
    expect(at(60, 0)).toBe("none were seen in the 7 days before");
  });

  it("names a holiday in either week", () => {
    expect(weekHolidays(doc, String)).toBeNull();
    expect(weekHolidays({ ...doc, holidays: ["2026-12-25"] }, String)).toBe("Christmas Day (2026-12-25)");
  });
});
