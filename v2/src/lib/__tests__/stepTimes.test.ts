import { describe, expect, it } from "vitest";

import { figureOver, stepTimes, type StepDays } from "@/lib/stepTimes";
import { parseTimeFrame, timeFrameDays, timeFrameKey, timeFrameWords, type TimeFrame } from "@/lib/timeFrame";

import parity from "../../../scripts/data/step_times_parity.json";

const TODAY = "2026-12-22";
const days = (key: string) => timeFrameDays(parseTimeFrame(key)!, TODAY, "2019-03-04");

describe("a time frame a reader picks", () => {
  it("covers whole days, both ends in, and never runs past today", () => {
    expect(days("6")).toEqual({ from: "2026-06-23", to: TODAY });
    expect(days("2026-11")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(days("2028-02").from).toBe("2028-02-01");
    expect(days("2026-12")).toEqual({ from: "2026-12-01", to: TODAY });
    expect(days("2026-07-01..2026-09-30")).toEqual({ from: "2026-07-01", to: "2026-09-30" });
    expect(days("all")).toEqual({ from: "2019-03-04", to: TODAY });
  });

  it("reads back from the address as it was picked, and refuses what isn't a frame", () => {
    for (const key of ["1", "12", "2026-11", "2026-07-01..2026-09-30", "all"]) expect(timeFrameKey(parseTimeFrame(key)!)).toBe(key);
    for (const bad of ["", null, "5", "2026-13", "2026-02-30..2026-03-01", "2026-09-30..2026-07-01", "2026-07-01..", "x"]) expect(parseTimeFrame(bad)).toBeNull();
    expect(timeFrameWords(parseTimeFrame("1") as TimeFrame)).toBe("in the last month");
    expect(timeFrameWords(parseTimeFrame("2026-07-01..2026-09-30") as TimeFrame)).toBe("from July 1, 2026 to September 30, 2026");
  });
});

describe("a step's figure over that frame", () => {
  it("works out what the hourly build works out over the same cases", () => {
    for (const c of parity.cases) expect(figureOver(c.days)).toEqual({ n: c.days.length, ...c.figure });
  });

  it("counts a case by the day it finished, or by the day it started, and shows no share of a handful", () => {
    // Finished Jan 11 after 10 days, Jan 31 after 40 (so started Dec 22 of the year before).
    const stored: StepDays = { today: TODAY, from: "2026-01-01", rows: [[10, 10], [30, 40]] };
    const january = { from: "2026-01-01", to: "2026-01-31" };
    expect(stepTimes(stored, january).n).toBe(2);
    expect(stepTimes(stored, january, "started")).toMatchObject({ n: 1, median: null, within: null, earliest: "2025-12-22" });
    expect(stepTimes(stored, { from: "2026-01-12", to: "2026-01-30" }).n).toBe(0);
  });
});
