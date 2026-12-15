import { describe, expect, it } from "vitest";

import { daysScaleTop, linePicture, spreadPicture, type FinalActionReading } from "../pictures";

// The home's two pictures: where the scale ends, where the bands and ticks sit, and where "You" goes.
describe("the spread of people like you", () => {
  it("ends its scale a whole 60 days past the furthest of the middle half and the person's own day", () => {
    expect(daysScaleTop([])).toBe(60);
    expect(daysScaleTop([200])).toBe(240);
    expect(daysScaleTop([240])).toBe(240);
    expect(spreadPicture({ p25: 120, median: 180, p75: 260, days: 210 }).top).toBe(300);
    // A person past everyone's middle half widens the scale to hold their own day.
    expect(spreadPicture({ p25: 120, median: 180, p75: 260, days: 410 }).top).toBe(420);
  });

  it("puts the band, the median and You at their days on that scale", () => {
    const p = spreadPicture({ p25: 120, median: 180, p75: 260, days: 210 });
    expect(p.from).toBeCloseTo(40);
    expect(p.to).toBeCloseTo(86.667, 2);
    expect(p.median).toBeCloseTo(60);
    expect(p.you).toBeCloseTo(70);
    expect(p.where).toBe("within");
    expect(p.youAnchor).toBe("middle");
  });

  it("says where the person's day falls, and keeps the You label on the bar at either end", () => {
    const early = spreadPicture({ p25: 120, median: 180, p75: 260, days: 5 });
    expect(early.where).toBe("before");
    expect(early.youAnchor).toBe("start");
    const late = spreadPicture({ p25: 120, median: 180, p75: 260, days: 410 });
    expect(late.where).toBe("past");
    expect(late.you).toBeCloseTo(97.6, 1);
    expect(late.youAnchor).toBe("end");
    expect(spreadPicture({ p25: 120, median: 180, p75: 260, days: 260 }).where).toBe("within");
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
