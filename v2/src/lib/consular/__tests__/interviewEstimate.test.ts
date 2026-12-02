import { describe, expect, it } from "vitest";

import { estimateScheduling, schedulingReadings, type SchedulingReading } from "../interviewEstimate";

/**
 * When NVC should reach a case's documentarily complete month at a consulate, from State's monthly scheduling
 * readings: the month being scheduled now, and how fast that month has moved at this post.
 */

/** A reading a month: State's update day and the month it showed as being scheduled. */
const monthly = (pairs: [string, string | null][]): SchedulingReading[] => pairs.map(([asOf, month]) => ({ asOf, month }));

// Mumbai's employment readings, shaped like State's: two months back in Apr 2025, seven back by Nov 2026.
const MUMBAI = monthly([
  ["2025-04-28", "2025-02"],
  ["2025-06-03", "2025-05"],
  ["2025-09-02", "2025-08"],
  ["2025-10-09", "2025-09"],
  ["2025-11-12", "2025-10"],
  ["2025-12-08", "2025-12"],
  ["2026-01-08", "2025-12"],
  ["2026-02-03", "2026-01"],
  ["2026-03-04", "2026-01"],
  ["2026-04-02", "2026-01"],
  ["2026-06-04", "2026-02"],
  ["2026-07-08", "2026-02"],
  ["2026-10-07", "2026-04"],
  ["2026-11-06", "2026-04"],
]);

describe("estimateScheduling", () => {
  it("a case complete in or before the month being scheduled is being scheduled now", () => {
    const e = estimateScheduling(MUMBAI, "2026-03");
    expect(e).toMatchObject({ kind: "now", scheduling: "2026-04", asOf: "2026-11-06" });
    expect(estimateScheduling(MUMBAI, "2026-04").kind).toBe("now");
  });

  it("a later case gets the month NVC should reach it, early and late, from the post's own pace", () => {
    const e = estimateScheduling(MUMBAI, "2026-08");
    expect(e.kind).toBe("estimate");
    if (e.kind !== "estimate") return;
    expect(e.gapMonths).toBe(4);
    // The quicker and slower of the last 6 and 12 months' paces, as months of cases a calendar month.
    expect(e.pace.fast).toBeGreaterThanOrEqual(e.pace.slow);
    expect(e.pace.slow).toBeGreaterThan(0);
    // Never before the update it was read from, and the early month never after the late one.
    expect(e.reach.early >= "2026-11").toBe(true);
    expect(e.reach.early <= e.reach.late).toBe(true);
    // The last 12 months moved 6 months of cases (0.5 a month), the last 6 moved 2 in 5 (0.4): four months of cases
    // take 8 to 10 months from the November update.
    expect(e.pace).toEqual({ fast: 0.5, slow: 0.4 });
    expect(e.reach).toEqual({ early: "2027-07", late: "2027-09" });
  });

  it("says the post is caught up when it schedules its own update's month", () => {
    const current = monthly([
      ["2026-09-03", "2026-09"],
      ["2026-10-07", "2026-10"],
      ["2026-11-06", "2026-11"],
    ]);
    expect(estimateScheduling(current, "2026-12")).toMatchObject({ kind: "current", scheduling: "2026-11" });
  });

  it("gives no month when the post hasn't moved, rather than a date years away", () => {
    const stuck = monthly([
      ["2025-11-12", "2024-03"],
      ["2026-02-03", "2024-03"],
      ["2026-05-04", "2024-03"],
      ["2026-08-05", "2024-03"],
      ["2026-11-06", "2024-03"],
    ]);
    expect(estimateScheduling(stuck, "2025-01")).toMatchObject({ kind: "stalled", scheduling: "2024-03", sinceMonths: 12 });
  });

  it("says when it can't tell: no month shown, too few readings, or a case month not given", () => {
    expect(estimateScheduling(monthly([["2026-11-06", null]]), "2026-08").kind).toBe("unknown");
    expect(estimateScheduling([], "2026-08").kind).toBe("unknown");
    // One month of history is no pace.
    const short = monthly([
      ["2026-10-07", "2026-01"],
      ["2026-11-06", "2026-02"],
    ]);
    expect(estimateScheduling(short, "2026-08").kind).toBe("unknown");
    expect(estimateScheduling(MUMBAI, "").kind).toBe("unknown");
    expect(estimateScheduling(MUMBAI, "2026-13").kind).toBe("unknown");
  });

  it("reads the newest update whatever order the readings come in, and skips readings with no month", () => {
    const shuffled = [...MUMBAI].reverse();
    shuffled.splice(3, 0, { asOf: "2026-08-05", month: null });
    expect(estimateScheduling(shuffled, "2026-08")).toEqual(estimateScheduling(MUMBAI, "2026-08"));
  });

  it("a wait past ten years is said as one, never a month", () => {
    const crawl = monthly([
      ["2025-11-12", "2015-01"],
      ["2026-11-06", "2015-02"],
    ]);
    expect(estimateScheduling(crawl, "2026-01")).toMatchObject({ kind: "beyond", scheduling: "2015-02" });
  });
});

describe("schedulingReadings", () => {
  it("splits a post's updates into each kind of case's readings, keeping a month State didn't show as null", () => {
    const cells = (e: string | null, f: string | null, i: string | null) => ({
      employment: { month: e },
      family: { month: f },
      immediate: { month: i },
    });
    expect(
      schedulingReadings([
        { asOf: "2026-10-07", cells: cells("2026-03", "2025-01", null) },
        { asOf: "2026-11-06", cells: cells("2026-04", "2025-02", "2026-03") },
      ]),
    ).toEqual({
      employment: [{ asOf: "2026-10-07", month: "2026-03" }, { asOf: "2026-11-06", month: "2026-04" }],
      family: [{ asOf: "2026-10-07", month: "2025-01" }, { asOf: "2026-11-06", month: "2025-02" }],
      immediate: [{ asOf: "2026-10-07", month: null }, { asOf: "2026-11-06", month: "2026-03" }],
    });
  });
});
