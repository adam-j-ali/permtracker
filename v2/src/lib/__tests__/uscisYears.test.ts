import { describe, expect, it } from "vitest";

import { caseYears, hasLongView, type QuarterCounts } from "../uscisYears";

const q = (fy: number, quarter: number, over: Partial<QuarterCounts> = {}): QuarterCounts => ({
  fy, quarter, received: 100, approved: 80, denied: 20, pending: 1000 + quarter, ...over,
});
const year = (fy: number) => [1, 2, 3, 4].map((n) => q(fy, n));

describe("caseYears", () => {
  it("adds four quarters and takes pending from the year's last day", () => {
    const { years } = caseYears(year(2019));
    expect(years).toEqual([{ fy: 2019, missing: [], received: 400, approved: 320, denied: 80, pending: 1004 }]);
  });

  it("leaves a year with three quarters as a gap that names the missing one, never a smaller sum", () => {
    const { years } = caseYears([...year(2019), ...[1, 2, 4].map((n) => q(2020, n)), ...year(2021)]);
    expect(years[1]).toEqual({ fy: 2020, missing: [3], received: null, approved: null, denied: null, pending: null });
  });

  it("names a fiscal year with nothing held between two that are", () => {
    const { years } = caseYears([...year(2019), ...year(2021)]);
    expect(years.map((y) => [y.fy, y.missing.length])).toEqual([[2019, 0], [2020, 4], [2021, 0]]);
  });

  it("never reads a withheld cell as zero", () => {
    const rows = year(2019);
    rows[2] = q(2019, 3, { denied: null });
    expect(caseYears(rows).years[0]).toMatchObject({ denied: null, approved: 320 });
  });

  it("leaves out a withheld cell on a tiny line of a big form and says so", () => {
    const big = year(2019).map((r) => ({ ...r, line: "Employment", approved: 50_000 }));
    const tiny = [1, 2, 3, 4].map((n) => ({ ...q(2019, n, { approved: n === 2 ? null : 3 }), line: "Tiny" }));
    const got = caseYears([...big, ...tiny]);
    expect(got.years[0]!.approved).toBe(200_009);
    expect(got.leftOut).toBe(true);
  });

  it("keeps the gap where the withheld line is a large one", () => {
    const rows = [...year(2019).map((r) => ({ ...r, line: "A" })), ...year(2019).map((r) => ({ ...r, line: "B" }))];
    rows[5] = { ...rows[5]!, approved: null };
    expect(caseYears(rows).years[0]!.approved).toBeNull();
  });

  it("keeps the year in progress apart from the whole years", () => {
    const got = caseYears([...year(2019), q(2020, 1), q(2020, 2)]);
    expect(got.years.map((y) => y.fy)).toEqual([2019]);
    expect(got.running).toMatchObject({ fy: 2020, quarters: 2, received: 200, pending: 1002 });
    expect(got.asOf).toBe("2020-Q2");
  });

  it("shows the long view from three whole years", () => {
    expect(hasLongView(caseYears([...year(2019), ...year(2020)]))).toBe(false);
    expect(hasLongView(caseYears([...year(2019), ...year(2020), ...year(2021)]))).toBe(true);
  });
});
