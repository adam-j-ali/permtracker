import { describe, expect, it } from "vitest";

import { approvedMonths, approvedWithin, filedLines, filedMonthLines, filedOn, largestMonths, withinLine, type FilingRecord } from "./dacaRecord";

const RECORD: FilingRecord = {
  to: "2026-12-21",
  step: 15,
  filed: [
    ["2026-07-06", 1_000, 500, 10, 29, [0, 300, 350, 400, 400, 400, 400, 420, 440, 460]],
    ["2026-07-13", 1_000, 500, 10, 29, [0, 300, 350, 400, 400, 400, 400, 420, 440, 460]],
    ["2026-07-20", 1_000, 500, 10, 29, [0, 300, 350, 400, 400, 400, 400, 420, 440]],
    ["2026-07-27", 1_000, 500, 10, 29, [0, 200, 250, 300, 300, 300, 300, 320, 340]],
    ["2026-08-10", 1_000, 100, 0, 29, [0, 100, 100, 100, 100, 100, 100, 100]],
  ],
  filed_months: [["2026-08-01", 1_050, 105, 0, 29, [0, 105, 105, 105, 105, 105, 105]]],
  months: { "2026-12-07": [200, [["2026-11", 200, 28]]], "2026-12-14": [1_000, [["2026-02", 100, 294], ["2026-04", 300, 256], ["2026-11", 400, 28]]] },
};

describe("what became of the week the reader filed", () => {
  it("counts the week, those approved and those waiting", () => {
    const got = filedOn(RECORD, "2026-07-26")!;
    expect(got).toEqual({ kind: "week", week: RECORD.filed[2] });
    expect(filedLines(RECORD, got)).toEqual([
      "We checked 1,000 requests USCIS received in the week of July 20, 2026. By December 21, 2026, 500 (50%) were approved and 490 (49%) were still waiting. The approved share is give or take 3.1 points.",
      "Half of the approved ones took 29 days or less. The ones still waiting had waited 148 to 154 days.",
    ]);
  });

  it("says when a day is before the record, after it, or in a week with too few", () => {
    expect(filedOn(RECORD, "2026-07-05")).toEqual({ kind: "before", first: "2026-07-06" });
    expect(filedOn(RECORD, "2026-08-17")).toEqual({ kind: "after", newest: "2026-08-10" });
    expect(filedOn(RECORD, "2026-08-05")).toEqual({ kind: "few", month: RECORD.filed_months[0] });
    expect(filedMonthLines(RECORD, RECORD.filed_months[0]!)).toEqual([
      "We checked 1,050 requests USCIS received in August 2026. By December 21, 2026, 105 (10%) were approved and 945 (90%) were still waiting. The approved share is give or take 2 points.",
      "Half of the approved ones took 29 days or less. The ones still waiting had waited 112 to 142 days.",
    ]);
    expect(filedOn({ ...RECORD, filed: [] }, "2026-08-05")).toBeNull();
  });
});

describe("how recent filings did in the days a reader has left", () => {
  it("pools the four newest weeks that have had that long, rounding the days down", () => {
    expect(approvedWithin(RECORD, 149)).toEqual({ from: "2026-07-06", to: "2026-08-02", days: 135, filed: 4_000, approved: 1_660 });
    expect(withinLine(approvedWithin(RECORD, 135)!)).toContain("(42%) were approved within 135 days.");
  });

  it("says nothing when a week between them has too few, so the dates it prints are the weeks it counted", () => {
    expect(approvedWithin(RECORD, 120)).toBeNull();
  });

  it("says nothing past what four weeks have had, or under one step", () => {
    expect(approvedWithin(RECORD, 150)).toBeNull();
    expect(approvedWithin(RECORD, 14)).toBeNull();
    expect(approvedWithin(RECORD, -3)).toBeNull();
  });
});

describe("which filing months a week's approvals came from", () => {
  it("names the two largest groups, never one middle", () => {
    expect(largestMonths(approvedMonths(RECORD, null)!)).toBe(
      "In the week of December 14, 2026, USCIS approved I-821Ds from 3 filing months. The two largest groups were filed in November 2026 (40%, after a median of 28 days) and April 2026 (30%, after a median of 256 days).",
    );
    expect(approvedMonths(RECORD, "2026-12-07")!.week).toBe("2026-12-07");
    expect(approvedMonths(RECORD, "2025-01-06")!.week).toBe("2026-12-14");
  });
});
