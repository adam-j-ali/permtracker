import { describe, expect, it } from "vitest";

import { monthLine, monthLinesOf, openingMonth, pickMonths, type MonthLinesDoc } from "@/lib/monthLines";

const WEEKS = ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27", "2027-01-03", "2027-01-10"];
const doc = (weeks: number, forms: MonthLinesDoc["forms"]): MonthLinesDoc => ({ weeks: WEEKS.slice(0, weeks), forms });
const I485 = (rows: MonthLinesDoc["forms"][string], weeks = 6) => monthLinesOf(doc(weeks, { "I-485": rows }), "I-485")!;

describe("how a filing month empties out", () => {
  it("says how many are waiting, against four finished weeks back, with the year earlier under it", () => {
    const lines = I485([
      ["2025-03", 2000, [720, 716, 712, 708, 704, 700]],
      ["2026-03", 1000, [660, 650, 640, 630, 620, 610]],
    ]);
    const got = monthLine(lines, "2026-03")!;
    expect(got.headline).toBe("61 of 100 filed in March 2026 are still waiting, 4 fewer than a month ago.");
    expect(got.before).toEqual({ month: "2025-03", line: "Of those filed a year earlier, in March 2025, it's 35 of 100." });
    expect(got.basis).toBe("Counted from 1,000 I-485s with IOE numbers, as of January 10, 2027. The share still open is give or take 4 in 100.");
    expect(got.points.at(-1)).toEqual({ week: "2027-01-10", now: 61, before: 35 });
  });

  it("says how far back it compares until there are four weeks, from the first week the month is held", () => {
    expect(monthLine(I485([["2026-03", 1000, [660, 650, 640]]], 3), "2026-03")!.headline).toContain("2 fewer than 2 weeks ago.");
    expect(monthLine(I485([["2026-12", 1000, [null, null, null, null, 990, 940]]]), "2026-12")!.headline).toContain("5 fewer than a week ago.");
    expect(monthLine(I485([["2026-03", 1000, [660]]], 1), "2026-03")!.headline).toBe("66 of 100 filed in March 2026 are still waiting.");
  });

  it("never rounds to a clean none or all the counts don't have", () => {
    const said = (line: number[]) => monthLine(I485([["2026-03", 1000, line]], 2), "2026-03")!.headline;
    expect(said([9, 3])).toBe("Fewer than 1 of 100 filed in March 2026 are still waiting.");
    expect(said([999, 998])).toBe("More than 99 of 100 filed in March 2026 are still waiting.");
    expect(said([1000, 1000])).toBe("100 of 100 filed in March 2026 are all still waiting.");
    expect(said([9, 0])).toBe("0 of 100 filed in March 2026 are still waiting, 1 fewer than a week ago.");
    expect(said([612, 611])).toContain("about the same as a week ago.");
    expect(said([600, 620])).toContain("2 more than a week ago.");
  });

  it("offers two years of months, opens on the one nearest half, and leaves out one with too few cases", () => {
    const lines = I485([
      ["2023-12", 1000, [500]],
      ["2025-03", 1000, [300]],
      ["2026-03", 1000, [480]],
      ["2026-04", 99, [50]],
      ["2026-05", 4, [2]],
      ["2026-11", 1000, [990]],
    ], 1);
    expect(pickMonths(lines)).toEqual(["2026-11", "2026-04", "2026-03", "2025-03"]);
    expect(openingMonth(lines)).toBe("2026-03");
    expect(monthLine(lines, "2026-05")).toBeNull();
    expect(monthLinesOf(doc(1, {}), "I-485")).toBeNull();
  });
});
