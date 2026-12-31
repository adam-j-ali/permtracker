import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { figureOver, heldChoices, heldFrames, joinHeld, parseStepAsk, STEP_CATEGORIES, stepTimes, type StepDays } from "@/lib/stepTimes";
import { dayNumber } from "@convex/lib/time";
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

  it("gives each of the last six months its own count, whatever frame was picked, and no middle wait to a handful", () => {
    // 2026-12-01 is day 334 from 2026-01-01; the last day of November is 333.
    const stored: StepDays = { today: TODAY, from: "2026-01-01", rows: [[100, 9], [333, 50], [334, 10], [335, 20], [336, 30], [337, 40], [338, 50]] };
    const { months } = stepTimes(stored, { from: "2026-01-01", to: "2026-01-31" });
    expect(months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(months.at(-2)).toEqual({ month: "2026-11", n: 1, median: null });
    expect(months.at(-1)).toEqual({ month: "2026-12", n: 5, median: 30 });
  });

  it("asks for a category by the build's own keys, and for no other", () => {
    const build = readFileSync("scripts/lib_reported_summary.py", "utf8").match(/^READER_CATEGORIES = \{(.*)\}$/m)![1]!;
    expect([...build.matchAll(/"([a-z0-9-]+)": \(/g)].map((m) => m[1])).toEqual(Object.keys(STEP_CATEGORIES));
    expect(parseStepAsk({ step: "i485-gc", basis: "eb3" })).toMatchObject({ basis: "eb3" });
    expect(parseStepAsk({ step: "i485-gc", basis: "eb9" })).toBeNull();
  });

  it("counts a case by the day it finished, or by the day it started, and shows no share of a handful", () => {
    // Finished Jan 11 after 10 days, Jan 31 after 40 (so started Dec 22 of the year before).
    const stored: StepDays = { today: TODAY, from: "2026-01-01", rows: [[10, 10], [30, 40]] };
    const january = { from: "2026-01-01", to: "2026-01-31" };
    expect(stepTimes(stored, january).n).toBe(2);
    expect(stepTimes(stored, january, "started")).toMatchObject({ n: 1, median: null, within: null });
    expect(stepTimes(stored, { from: "2026-01-12", to: "2026-01-30" }).n).toBe(0);
  });
});

describe("who isn't in a frame's figure", () => {
  const from = "2026-01-01";
  const day = (iso: string) => dayNumber(iso) - dayNumber(from);
  const stored: StepDays = {
    today: "2026-11-19",
    from,
    // Ten finished in 100 days each, so the long wait (p75) is 100.
    rows: Array.from({ length: 10 }, (_, i) => [day("2026-10-01") + i, 100] as const),
    // Six began 40 days ago, five 200 days ago, three before the frame and its long wait.
    open: [...Array(3).fill(day("2026-02-01")), ...Array(5).fill(day("2026-05-03")), ...Array(6).fill(day("2026-10-10"))],
  };
  it("counts those who began within the frame or the long wait before it, and who's past that wait", () => {
    const got = stepTimes(stored, { from: "2026-06-01", to: "2026-11-19" });
    expect([got.p75, got.open, got.openLonger]).toEqual([100, 11, 5]);
  });
  it("never says a count under five, and says nothing where the list holds no open cases", () => {
    const few = stepTimes({ ...stored, open: stored.open!.slice(0, 4) }, { from: "2026-01-01", to: "2026-11-19" });
    expect([few.open, few.openLonger]).toEqual([null, null]);
    expect(stepTimes({ ...stored, open: undefined }, { from: "2026-06-01", to: "2026-11-19" }).open).toBeUndefined();
  });
});

describe("the picks a time frame box offers", () => {
  // Five cases finishing in March 2026 and four in April, of 10 days each, counted from 2019-01-01.
  const at = (iso: string) => dayNumber(iso) - dayNumber("2019-01-01");
  const stored: StepDays = {
    today: "2026-04-30",
    from: "2019-01-01",
    rows: [...Array.from({ length: 5 }, () => [at("2026-03-10"), 10] as const), ...Array.from({ length: 4 }, () => [at("2026-04-20"), 10] as const)],
  };

  it("offers a month and a span only where enough cases fall, and each has a figure", () => {
    const held = heldFrames([stored]);
    expect(heldChoices(held).held).toEqual(["2026-03"]);
    expect(held.spans).toEqual([2, 3, 6, 12]);
    for (const month of heldChoices(held).held!) {
      expect(stepTimes(stored, timeFrameDays({ kind: "month", month }, stored.today, stored.from)).median).not.toBeNull();
    }
  });

  it("counts by the day started when asked, and joins the lists under one box", () => {
    // Started 10 days before the end: the five on February 28 and the four on April 10.
    expect(heldChoices(heldFrames([stored], "started")).held).toEqual(["2026-02"]);
    const april = heldFrames([{ ...stored, rows: Array.from({ length: 5 }, () => [at("2026-04-20"), 10] as const) }]);
    expect(heldChoices(joinHeld([heldFrames([stored]), april])).held).toEqual(["2026-03", "2026-04"]);
  });
});
