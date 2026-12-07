import { describe, expect, it } from "vitest";

import { dolUpdateRows } from "../dolUpdates";

const base = { pwdAsOf: null, pwdQueues: [], pwdPermBacklog: [], pwdReviews: [], sourceUrl: "https://flag.dol.gov/processingtimes", fetchedAt: 0 };

describe("dolUpdateRows: every DOL update, newest first", () => {
  it("reads the month-based layout: the queue months and the analyst review average with its month", () => {
    const [row] = dolUpdateRows([
      {
        ...base,
        permAsOf: "2024-11-26",
        permQueues: [
          { queue: "Analyst Review", priorityDate: "2023-08", raw: "August 2023" },
          { queue: "Audit Review", priorityDate: "2022-12", raw: "December 2022" },
        ],
        permAverageDays: [{ determination: "Analyst Review", month: "2024-10", calendarDays: 439, raw: "439" }],
        archivedFrom: "https://web.archive.org/web/20241201234738/https://flag.dol.gov/processingtimes",
      },
    ]);
    expect(row).toEqual({
      asOf: "2024-11-26",
      analystMonth: "2023-08",
      auditMonth: "2022-12",
      averageDays: 439,
      averageMonth: "2024-10",
      averageWindow: null,
      archivedFrom: "https://web.archive.org/web/20241201234738/https://flag.dol.gov/processingtimes",
    });
  });

  it("reads the layout from Oct 31 2026: no queue month, the average over DOL's shortest window", () => {
    const [row] = dolUpdateRows([
      {
        ...base,
        permAsOf: "2026-10-31",
        permQueues: [],
        permAverageDays: [
          { determination: "Analyst Review", month: null, period: "Last 30 Days", calendarDays: 300, raw: "300" },
          { determination: "Analyst Review", month: null, period: "Last 90 Days", calendarDays: 315, raw: "315" },
        ],
      },
    ]);
    expect(row).toMatchObject({ analystMonth: null, auditMonth: null, averageDays: 300, averageMonth: null, averageWindow: "Last 30 Days", archivedFrom: null });
  });

  it("lists the newest first, once per DOL date", () => {
    const r = (permAsOf: string) => ({ ...base, permAsOf, permQueues: [], permAverageDays: [] });
    expect(dolUpdateRows([r("2025-01-02"), r("2026-03-01"), r("2025-01-02")]).map((x) => x.asOf)).toEqual(["2026-03-01", "2025-01-02"]);
  });
});
