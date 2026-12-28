import { describe, expect, it } from "vitest";

import { approvalDaysLine, approvedInDays, type ApprovalDay } from "./blockApprovals";

// Monday, December 28 2026: the days behind it hold a weekend and Christmas.
const TODAY = "2026-12-28";
const days: ApprovalDay[] = [
  ["2026-12-28", 0],
  ["2026-12-27", 2],
  ["2026-12-26", 0],
  ["2026-12-25", 0],
  ["2026-12-24", 16],
  ["2026-12-23", 40],
  ["2026-12-22", 1],
  ["2026-12-21", 99],
];

describe("approvalDaysLine", () => {
  it("names today, yesterday and the newest earlier day with any, past a weekend and a holiday", () => {
    expect(approvalDaysLine([["2026-12-28", 0], ["2026-12-27", 2], ["2026-12-24", 16], ["2026-12-23", 40]], TODAY, TODAY)).toBe(
      "Approved so far: 0 today, 2 yesterday, 16 on Thu, Dec 24.",
    );
    expect(approvalDaysLine([["2026-12-24", 1200]], TODAY, TODAY)).toBe(
      "Approved so far: 0 today, 0 yesterday, 1,200 on Thu, Dec 24.",
    );
    expect(approvalDaysLine([["2026-12-28", 3]], TODAY, TODAY)).toBe("Approved so far: 3 today, 0 yesterday.");
  });

  it("names every day by its date for a reader whose day isn't known", () => {
    expect(approvalDaysLine(days, TODAY, null)).toBe("Approved so far: 0 on Mon, Dec 28, 2 on Sun, Dec 27, 16 on Thu, Dec 24.");
    expect(approvalDaysLine([[TODAY, 0]], TODAY, null)).toBe("None approved so far in the 7 days to Mon, Dec 28.");
  });

  it("never claims a day the counts don't reach", () => {
    expect(approvalDaysLine(days.slice(1), "2026-12-27", TODAY)).toBe("Approved so far: 2 yesterday, 16 on Thu, Dec 24.");
    expect(approvalDaysLine(days.slice(4), "2026-12-24", TODAY)).toBe("Approved so far: 16 on Thu, Dec 24.");
  });

  it("says none when the whole window is zero, and nothing when the counts are old", () => {
    const zero: ApprovalDay[] = [["2026-12-27", 0]];
    expect(approvalDaysLine(zero, TODAY, TODAY)).toBe("None approved so far in the last 7 days.");
    expect(approvalDaysLine([], "2026-12-27", TODAY)).toBe("None approved so far in the last 7 days.");
    expect(approvalDaysLine(zero, "2026-12-26", TODAY)).toBeNull();
  });
});

describe("approvedInDays", () => {
  it("adds up the 7 days ending on the data's day, and no earlier one", () => {
    expect(approvedInDays(days, TODAY)).toBe(59);
    expect(approvedInDays([], TODAY)).toBe(0);
  });
});
