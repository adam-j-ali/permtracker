import { describe, expect, it } from "vitest";

import { shareBeyond } from "@/lib/reportedSummary";
import { timelineStanding } from "@/lib/timelineStanding";
import type { StepFiguresPayload } from "@/lib/caseStepEstimates";

/** 100 people: 10 under 30 days, 70 from 30 to 59, 15 from 60 to 89, 5 from 90 on. */
const bins = { width: 30, top: 90, counts: [10, 70, 15, 5] };
const figures = (n: number) => ({ steps: { i485: { community: { median: 45, p25: 35, p75: 58, n, windowDays: 365, bins } } } }) as unknown as StepFiguresPayload;
const said = (greenCardOn: string, n = 100) => timelineStanding({ i485FiledOn: "2026-01-01", greenCardOn }, figures(n), "2026-12-01")[0];

describe("shareBeyond", () => {
  it("counts only buckets wholly past the one the days fall in", () => {
    expect(shareBeyond(bins, 29, "more")).toEqual({ percent: 90, of: 100 });
    expect(shareBeyond(bins, 30, "more")).toEqual({ percent: 20, of: 100 });
    expect(shareBeyond(bins, 60, "fewer")).toEqual({ percent: 80, of: 100 });
    expect(shareBeyond(bins, 500, "fewer")).toEqual({ percent: 95, of: 100 });
    expect(shareBeyond(bins, 500, "more")).toEqual({ percent: 0, of: 100 });
  });
  it("says nothing under 20 people, and never everyone", () => {
    expect(shareBeyond({ width: 30, top: 30, counts: [10, 9] }, 0, "more")).toBeNull();
    expect(shareBeyond({ width: 30, top: 30, counts: [0, 40] }, 0, "more")).toEqual({ percent: 99, of: 40 });
  });
});

describe("timelineStanding", () => {
  it("gives the share when the buckets bear out three in four, the words when they don't", () => {
    expect(said("2026-01-21")).toContain("20 days: faster than at least 90% of the 100 people who reported one");
    expect(said("2026-02-03")).toContain("33 days: faster than three in four of the 100 people who reported one");
    expect(said("2026-04-11")).toContain("100 days: slower than at least 95% of the 100 people");
  });
  it("says nothing of a group under 20", () => {
    expect(said("2026-01-21", 19)).toBeUndefined();
  });
});
