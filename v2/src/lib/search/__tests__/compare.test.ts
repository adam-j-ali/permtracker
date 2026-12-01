import { describe, expect, it } from "vitest";
import { change, comparisonFor, PRESETS } from "../compare";
import { periodOf } from "../periods";

describe("comparisonFor", () => {
  it("a finished month against the month before it, whole", () => {
    const c = comparisonFor("previous", periodOf("2026-10-15", "month"), "2026-12-01");
    expect(c.base).toEqual({ grain: "month", start: "2026-10-01", end: "2026-10-31" });
    expect(c.against).toEqual({ grain: "month", start: "2026-09-01", end: "2026-09-30" });
    expect(c.toDate).toBe(false);
    expect(c.label).toBe("Oct 2026 vs Sep 2026");
  });

  it("the month in progress against the month before it to the same day, never a part month against a whole one", () => {
    const c = comparisonFor("previous", periodOf("2026-12-01", "month"), "2026-12-10");
    expect(c.toDate).toBe(true);
    expect([c.base.start, c.base.end]).toEqual(["2026-12-01", "2026-12-10"]);
    expect([c.against.start, c.against.end]).toEqual(["2026-11-01", "2026-11-10"]);
    expect(c.label).toBe("Dec 1 to Dec 10, 2026 vs Nov 1 to Nov 10, 2026");
  });

  it("to the same day stops at the shorter month's end", () => {
    const c = comparisonFor("previous", periodOf("2026-03-31", "month"), "2026-03-31");
    expect([c.against.start, c.against.end]).toEqual(["2026-02-01", "2026-02-28"]);
  });

  it("the week in progress against last week to the same weekday", () => {
    // Thursday Dec 3 2026: Monday Nov 30 to Dec 3, against Monday Nov 23 to Thursday Nov 26.
    const c = comparisonFor("previous", periodOf("2026-12-03", "week"), "2026-12-03");
    expect([c.base.start, c.base.end, c.against.start, c.against.end]).toEqual([
      "2026-11-30",
      "2026-12-03",
      "2026-11-23",
      "2026-11-26",
    ]);
  });

  it("the same period a year earlier, to the same day when it's in progress, Feb 29 to Feb 28", () => {
    const whole = comparisonFor("last-year", periodOf("2026-04-10", "month"), "2026-12-01");
    expect([whole.against.start, whole.against.end]).toEqual(["2025-04-01", "2025-04-30"]);
    const leap = comparisonFor("last-year", periodOf("2028-02-29", "month"), "2028-02-29");
    expect([leap.base.end, leap.against.start, leap.against.end]).toEqual(["2028-02-29", "2027-02-01", "2027-02-28"]);
  });

  it("the last 30 days against the 30 before, ending on the day given", () => {
    const c = comparisonFor("last-30", periodOf("2026-12-01", "day"), "2026-12-01");
    expect([c.base.start, c.base.end, c.against.start, c.against.end]).toEqual([
      "2026-11-02",
      "2026-12-01",
      "2026-10-03",
      "2026-11-01",
    ]);
  });

  it("the fiscal year to date against last fiscal year to the same day, on its first day too", () => {
    const c = comparisonFor("fy-to-date", periodOf("2026-12-01", "day"), "2026-12-01");
    expect([c.base.start, c.base.end, c.against.start, c.against.end]).toEqual([
      "2026-10-01",
      "2026-12-01",
      "2025-10-01",
      "2025-12-01",
    ]);
    const first = comparisonFor("fy-to-date", periodOf("2026-10-01", "day"), "2026-10-01");
    expect([first.base.start, first.base.end, first.against.start, first.against.end]).toEqual([
      "2026-10-01",
      "2026-10-01",
      "2025-10-01",
      "2025-10-01",
    ]);
  });

  it("a filing month against the one before it, each seen at the same age", () => {
    // April's filings as they stand on Dec 1 are 244 days past April 1; March's at the same age is Oct 31.
    const c = comparisonFor("cohort", periodOf("2026-04-12", "month"), "2026-12-01");
    expect(c.base).toEqual({ grain: "month", start: "2026-04-01", end: "2026-04-30" });
    expect(c.against).toEqual({ grain: "month", start: "2026-03-01", end: "2026-03-31" });
    expect(c.ageDays).toBe(244);
    expect([c.baseAsOf, c.againstAsOf]).toEqual(["2026-12-01", "2026-10-31"]);
    expect(c.label).toBe("Apr 2026 vs Mar 2026, each 244 days after the month began");
  });

  it("refuses a period that hasn't started", () => {
    expect(() => comparisonFor("previous", periodOf("2027-01-05", "month"), "2026-12-01")).toThrow(/hasn't started/);
  });

  it("knows every preset it lists", () => {
    for (const p of PRESETS) expect(() => comparisonFor(p, periodOf("2026-06-10", "month"), "2026-12-01")).not.toThrow();
  });
});

describe("change", () => {
  it("gives the difference, the share of the earlier figure and which way it went", () => {
    expect(change(150, 100)).toEqual({ delta: 50, pct: 50, direction: "up" });
    expect(change(80, 100)).toEqual({ delta: -20, pct: -20, direction: "down" });
    expect(change(100, 100)).toEqual({ delta: 0, pct: 0, direction: "same" });
  });

  it("has no percent against nothing, rather than an infinite one", () => {
    expect(change(12, 0)).toEqual({ delta: 12, pct: null, direction: "up" });
    expect(change(0, 0)).toEqual({ delta: 0, pct: null, direction: "same" });
  });
});
