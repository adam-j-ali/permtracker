import { describe, expect, it } from "vitest";

import { decidedMonths, decidedYears, decidedYearSaid } from "../decidedByYear";

const d = (date: string, total: number) => ({ date, total });

describe("decisions by month and fiscal year", () => {
  it("keeps a month with no decisions at zero, and counts the days between two records as uncounted", () => {
    const months = decidedMonths([
      [d("2026-03-02", 5), d("2026-05-29", 7)],
      [d("2026-06-03", 2), d("2026-07-01", 3)],
    ]);
    expect(months).toEqual([
      ["2026-03", 5, 0],
      ["2026-04", 0, 0],
      // May 30 and 31, then June 1 and 2.
      ["2026-05", 7, 2],
      ["2026-06", 2, 2],
      ["2026-07", 3, 0],
    ]);
  });

  it("puts October in the next fiscal year and marks only a year still filling", () => {
    const record = [d("2023-10-02", 10), d("2024-09-30", 20), d("2024-10-01", 40), d("2025-09-30", 60), d("2025-10-01", 1)];
    const years = decidedYears(decidedMonths([record]), "2023-10-02", "2025-10-01");
    expect(years.map((y) => [y.fy, y.total, y.partial, y.uncounted])).toEqual([
      [2024, 30, false, 0],
      [2025, 100, false, 0],
      [2026, 1, true, 0],
    ]);
    expect(decidedYearSaid(years, String)).toBe("DOL decided 100 PERM cases in FY2025, against 30 in FY2024.");
  });

  it("leaves a year with uncounted days out of the comparison", () => {
    const years = decidedYears(
      decidedMonths([[d("2023-10-01", 10), d("2025-06-30", 20)], [d("2025-07-20", 5), d("2025-09-30", 5)]]),
      "2023-10-01",
      "2025-09-30",
    );
    expect(years[1]).toMatchObject({ fy: 2025, uncounted: 19, partial: false });
    expect(decidedYearSaid(years, String)).toBeNull();
  });
});
