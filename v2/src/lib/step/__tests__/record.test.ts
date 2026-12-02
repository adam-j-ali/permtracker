import { describe, expect, it } from "vitest";

import { dayState, packSeries, readSeries, tallySpan, type SeriesInput } from "../record";

/** A small decided record: Oct 2025 by month, then day by day from Nov 1 2025 to Dec 1 2026, with a hole in July. */
function decided(overrides: Partial<SeriesInput> = {}): SeriesInput {
  return {
    key: "decided",
    width: 3,
    first: "2025-09-01",
    last: "2026-12-01",
    dayFrom: "2025-11-01",
    workdays: true,
    valueOn: (day) => {
      if (day >= "2026-07-01" && day <= "2026-07-31") return null;
      const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
      return wd === 0 || wd === 6 ? [0, 0, 1] : [100, 5, 2];
    },
    soFar: { day: "2026-12-02", asOf: Date.parse("2026-12-02T14:41:00Z"), values: [40, 1, 0], sameHour: [{ day: "2026-12-01", values: [35, 2, 1] }] },
    ...overrides,
  };
}

describe("packing a record", () => {
  it("reads back every day and month it packed, and nothing it didn't", () => {
    const s = readSeries(packSeries(decided()));
    expect(s.day("2026-11-30")).toEqual([100, 5, 2]);
    expect(s.day("2026-11-29")).toEqual([0, 0, 1]);
    expect(s.day("2026-07-15")).toBeNull();
    expect(s.day("2026-12-02")).toBeNull();
    expect(s.month("2025-09")).toEqual([2200, 110, 52]);
    expect(s.month("2025-10")).toEqual([2300, 115, 54]);
    expect(s.month("2025-11")).toBeNull();
    expect(s.soFar?.values).toEqual([40, 1, 0]);
  });

  it("stays small: numbers in base 36, a quiet day as one character", () => {
    const wire = packSeries(decided());
    expect(wire.days.split(",").length).toBe(396);
    expect(wire.days.length).toBeLessThan(396 * 7);
    expect(wire.days).toContain(",0.0.1,");
  });

  it("takes a record's older months as whole months where it holds them by month only", () => {
    const files: Record<string, number> = { "2025-09": 9000, "2025-10": 120 };
    const s = readSeries(packSeries(decided({ width: 1, valueOn: () => [400], monthOn: (ym) => (ym in files ? [files[ym]!] : null) })));
    expect([s.month("2025-09"), s.month("2025-10")]).toEqual([[9000], [120]]);
    expect(s.day("2025-11-03")).toEqual([400]);
    const none = readSeries(packSeries(decided({ width: 1, valueOn: () => [400], monthOn: () => null })));
    expect(none.month("2025-09")).toBeNull();
  });

  it("holds a month with a day it can't read as not held, never as a short month", () => {
    const wire = packSeries(decided({ valueOn: (day) => (day === "2025-09-17" ? null : [1, 0, 0]) }));
    expect(readSeries(wire).month("2025-09")).toBeNull();
  });
});

describe("what a day is", () => {
  const s = readSeries(packSeries(decided()));
  const today = "2026-12-02";

  it("says DOL didn't work a weekend, a federal holiday or a shutdown day", () => {
    expect(dayState(s, "2026-11-29", today)).toBe("off");
    expect(dayState(s, "2026-11-26", today)).toBe("off");
    expect(dayState(s, "2026-11-30", today)).toBe("counted");
  });

  it("tells a day nobody counted from one not counted yet, and today from tomorrow", () => {
    expect(dayState(s, "2026-07-15", today)).toBe("missing");
    expect(dayState(s, "2026-12-02", today)).toBe("so-far");
    expect(dayState(s, "2026-12-03", today)).toBe("future");
    expect(dayState(s, "2025-08-30", today)).toBe("before");
    expect(dayState(s, "2025-09-15", today)).toBe("by-month");
    const lagging = readSeries(packSeries(decided({ last: "2026-11-27", soFar: null })));
    expect(dayState(lagging, "2026-11-30", today)).toBe("not-published");
    expect(dayState(lagging, "2026-12-02", today)).toBe("not-read");
  });

  it("counts every calendar day for a record of filings", () => {
    const filed = readSeries(packSeries({ ...decided(), key: "filed", width: 1, workdays: false, valueOn: () => [7] }));
    expect(dayState(filed, "2026-11-29", today)).toBe("counted");
  });
});

describe("adding up a span", () => {
  const s = readSeries(packSeries(decided()));

  it("sums the days, counts working days, and counts the working days nobody holds", () => {
    // Nov 2026: 21 weekdays, 19 of them working days (Veterans Day and Thanksgiving off), and 9 weekend days.
    const nov = tallySpan(s, "2026-11-01", "2026-11-30");
    expect(nov && "values" in nov ? nov.values : null).toEqual([2100, 105, 51]);
    expect(nov && "values" in nov ? [nov.workdays, nov.days, nov.missing] : null).toEqual([19, 30, 0]);
    const july = tallySpan(s, "2026-07-01", "2026-07-31");
    expect(july && "values" in july ? [july.days, july.missing] : null).toEqual([0, 22]);
  });

  it("reads whole months before the days start, and refuses part of one", () => {
    const fall = tallySpan(s, "2025-09-01", "2025-11-30");
    expect(fall && "values" in fall ? fall.values[0] : null).toBe(2200 + 2300 + 2000);
    expect(tallySpan(s, "2025-09-10", "2025-11-30")).toEqual({ refused: "by-month" });
  });
});
