import { describe, expect, it } from "vitest";

import { caseYears, hasLongView, yearsAnswer, yearsSentence, yearsTitle, type QuarterCounts } from "../uscisYears";

const q = (fy: number, quarter: number, over: Partial<QuarterCounts> = {}): QuarterCounts => ({
  fy, quarter, received: 100, approved: 80, denied: 20, completed: 100, pending: 1000 + quarter, ...over,
});
const year = (fy: number) => [1, 2, 3, 4].map((n) => q(fy, n));

describe("caseYears", () => {
  it("adds four quarters and takes pending from the year's last day", () => {
    const { years } = caseYears(year(2019));
    expect(years).toEqual([{ fy: 2019, missing: [], received: 400, approved: 320, denied: 80, completed: 400, pending: 1004 }]);
  });

  it("leaves a year with three quarters as a gap that names the missing one, never a smaller sum", () => {
    const { years } = caseYears([...year(2019), ...[1, 2, 4].map((n) => q(2020, n)), ...year(2021)]);
    expect(years[1]).toEqual({ fy: 2020, missing: [3], received: null, approved: null, denied: null, completed: null, pending: null });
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

  it("never calls a decision an approval where USCIS gives no approvals or denials", () => {
    const alone = (fy: number, completed: number) => [1, 2, 3, 4].map((n) => q(fy, n, { approved: null, denied: null, completed }));
    // Two years counted the old way, at a tenth of the size, then three with completions alone.
    const got = caseYears([...year(2019), ...year(2020), ...alone(2021, 1000), ...alone(2022, 1000), ...alone(2023, 500)]);
    expect(yearsTitle("N-648", got)).toBe("N-648 decisions by year");
    expect(yearsAnswer(got, "N-648s", "USCIS")!.a).toBe(
      "In fiscal year 2023 (October 2022 to September 2023) USCIS decided 2,000 N-648s and received 400. It doesn't say how many it approved or denied.",
    );
    expect(yearsSentence(got, "N-648s", "USCIS")).toBe("USCIS decided an average of 4,000 N-648s a year from FY2021 to FY2022. In FY2023 it decided 50% fewer.");
  });

  it("marks the I-589's years before referrals were denials, so no share is drawn for them", () => {
    const got = caseYears([...year(2020), ...year(2021)], "I-589");
    expect(got.years.map((y) => [y.fy, y.narrowDenials ?? false])).toEqual([[2020, true], [2021, false]]);
    expect(got.years[0]).toMatchObject({ denied: 80 });
    expect(caseYears(year(2019), "I-140").years[0]!.narrowDenials).toBeUndefined();
  });

  it("never compares an I-730 year that takes in overseas cases with the years before", () => {
    const grown = [1, 2, 3, 4].map((n) => q(2026, n, { approved: 800, received: 1000 }));
    const rows = [...year(2023), ...year(2024), ...year(2025), ...grown];
    expect(yearsSentence(caseYears(rows, "I-730"), "I-730s", "USCIS")).toBeNull();
    expect(yearsSentence(caseYears(rows, "I-140"), "I-140s", "USCIS")).not.toBeNull();
  });
});
