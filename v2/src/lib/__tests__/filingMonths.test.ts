import { describe, expect, it } from "vitest";

import { addFilingMonths, type FilingMonth } from "@/lib/byTheNumbers";
import { packFilingMonths, unpackFilingMonths } from "@/lib/filingMonthsPack";

const months: FilingMonth[] = [
  { month: "2026-10", filed: 10, newEmployers: 2, titles: [["COOK", 4], ["Welder", 3]], employers: [["a", "A", 5], ["b", "B", 2]] },
  { month: "2026-11", filed: 20, newEmployers: 3, titles: [["Cook", 6]], employers: [["a", "A Inc", 7], ["c", "C", 6]] },
];

describe("months of filings added up", () => {
  it("adds totals, and ranks only names in every month's list, so no count is short", () => {
    const sum = addFilingMonths(months);
    expect(sum.filed).toBe(30);
    expect(sum.newEmployers).toBe(5);
    expect(sum.titles).toEqual([["Cook", 10]]);
    expect(sum.employers).toEqual([["a", "A Inc", 12]]);
  });

  it("travels as page data and comes back the same", () => {
    expect(unpackFilingMonths(packFilingMonths(months))).toEqual(months);
  });
});
