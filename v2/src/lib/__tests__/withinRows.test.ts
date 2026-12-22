import { describe, expect, it } from "vitest";

import { withinRows, withinWords } from "@/lib/reportedSummary";

describe("how many had it within each number of months", () => {
  it("reads each mark as a share of the figure's own cases, and stops at the first that holds everyone", () => {
    const s = { n: 99, within: [[1, 0], [2, 4], [3, 9], [6, 99], [12, 99]] as const };
    expect(withinRows(s).map((r) => [r.label, r.count, r.share])).toEqual([
      ["1 month", 0, "none"],
      ["2 months", 4, "4.0%"],
      ["3 months", 9, "9.1%"],
      ["6 months", 99, "100%"],
    ]);
    expect(withinWords(s)).toBe("Within 1 month none, 2 months 4.0%, 3 months 9.1%, 6 months 100%.");
  });

  it("never rounds a mark up to everyone, and says nothing without counts", () => {
    expect(withinRows({ n: 1000, within: [[12, 999]] })[0]!.share).toBe("over 99%");
    expect(withinRows({ n: 5, within: null })).toEqual([]);
    expect(withinWords({ n: 5 })).toBeNull();
  });
});
