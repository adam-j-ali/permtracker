import { describe, expect, it } from "vitest";

import { daysScaleTop, linePicture, spreadWords, type FinalActionReading } from "../pictures";

// The home's two pictures: where the scale ends, where the bands and ticks sit, and where "You" goes.
describe("the spread of people like you", () => {
  it("ends its scale a whole 60 days past the furthest value", () => {
    expect(daysScaleTop([])).toBe(60);
    expect(daysScaleTop([200])).toBe(240);
    expect(daysScaleTop([240])).toBe(240);
  });

  it("says where the person's day falls among everyone's", () => {
    const at = (days: number) => spreadWords({ p25: 120, median: 180, p75: 260, days });
    expect(at(5)).toContain("is before the middle half");
    expect(at(260)).toContain("is inside the middle half");
    expect(at(410)).toContain("is past the middle half");
  });
});

describe("the priority date against the Final Action cutoff", () => {
  const reading = (priorityDate: string, latest: FinalActionReading["latest"], isCurrent: boolean): FinalActionReading => ({
    priorityDate,
    latest,
    bulletinMonth: "2026-12",
    isCurrent,
  });

  it("puts the earlier date a sixth in from the left and the later a sixth in from the right", () => {
    // Behind: the cutoff is the earlier date.
    const behind = linePicture(reading("2014-06-01", { kind: "date", iso: "2013-03-01" }, false))!;
    expect(behind.kind).toBe("date");
    if (behind.kind !== "date") return;
    expect(behind.cutoff).toBeCloseTo(100 / 6, 5);
    expect(behind.you).toBeCloseTo(500 / 6, 5);
    expect(behind.cutoffAnchor).toBe("start");
    expect(behind.youAnchor).toBe("end");
    expect(behind.current).toBe(false);
    expect(behind.words).toBe("About 15 months behind the cutoff");
    expect(behind.cutoffDay).toBe("Mar 1, 2013");
    // Current: the priority date is the earlier one, so You sits left of the cutoff, in the reached part.
    const current = linePicture(reading("2012-06-01", { kind: "date", iso: "2013-03-01" }, true))!;
    if (current.kind !== "date") throw new Error("expected a dated picture");
    expect(current.you).toBeLessThan(current.cutoff);
    expect(current.words).toBe("Current");
  });

  it("keeps two close dates apart, and counts a short gap in days and a long one in years", () => {
    const close = linePicture(reading("2013-03-11", { kind: "date", iso: "2013-03-01" }, false))!;
    if (close.kind !== "date") throw new Error("expected a dated picture");
    expect(close.you - close.cutoff).toBeCloseTo(100 * (10 / 90), 5);
    expect(close.words).toBe("10 days behind the cutoff");
    // The cutoff day itself isn't current, and the cutoff still has a day to move.
    const same = linePicture(reading("2013-03-01", { kind: "date", iso: "2013-03-01" }, false))!;
    if (same.kind !== "date") throw new Error("expected a dated picture");
    expect(same.you).toBe(50);
    expect(same.youAnchor).toBe("middle");
    expect(same.words).toBe("1 day behind the cutoff");
    const far = linePicture(reading("2023-03-01", { kind: "date", iso: "2013-03-01" }, false))!;
    expect(far.words).toBe("About 10 years behind the cutoff");
  });

  it("draws every date current under C, and nothing under U or with no cutoff", () => {
    expect(linePicture(reading("2020-01-01", { kind: "current" }, true))).toMatchObject({ kind: "open", you: 50, current: true });
    expect(linePicture(reading("2020-01-01", { kind: "unavailable" }, false))).toBeNull();
    expect(linePicture(reading("2020-01-01", null, false))).toBeNull();
  });
});
