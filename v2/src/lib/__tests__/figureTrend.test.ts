/**
 * The one rule for a figure's trend in words: the move from the first point to the last, its span said exactly, and
 * whether that move is good for the reader.
 */
import { describe, expect, it } from "vitest";

import { readTrend } from "@/lib/figureTrend";

describe("readTrend", () => {
  it("says nothing with fewer than two points", () => {
    expect(readTrend({ points: [5], goodWhen: "down", per: "month" })).toBeNull();
  });

  it("names thirteen monthly points as a year, and nine quarters as two years", () => {
    expect(readTrend({ points: [100, ...Array(11).fill(90), 80], goodWhen: "down", per: "month" })?.text).toBe("Down 20% from a year ago");
    expect(readTrend({ points: [100, ...Array(7).fill(90), 120], goodWhen: "down", per: "quarter" })?.text).toBe("Up 20% from two years ago");
  });

  it("counts other spans in months", () => {
    expect(readTrend({ points: [100, 100, 100, 110], goodWhen: "up", per: "month" })?.text).toBe("Up 10% from 3 months ago");
  });

  it("calls a move under 2% level, with a neutral tone", () => {
    expect(readTrend({ points: [100, 101], goodWhen: "up", per: "month" })).toEqual({
      text: "About the same as a month ago",
      dir: "level",
      tone: "neutral",
    });
  });

  it("marks the move good or bad by which way helps the reader", () => {
    expect(readTrend({ points: [100, 80], goodWhen: "down", per: "quarter" })?.tone).toBe("good");
    expect(readTrend({ points: [100, 80], goodWhen: "up", per: "quarter" })?.tone).toBe("bad");
  });

  it("reads yearly points in years: one step is a year, more are counted", () => {
    expect(readTrend({ points: [100, 150], goodWhen: "up", per: "year" })?.text).toBe("Up 50% from a year ago");
    expect(readTrend({ points: [200, 150, 100, 50, 100], goodWhen: "up", per: "year" })?.text).toBe("Down 50% from 4 years ago");
  });
});
