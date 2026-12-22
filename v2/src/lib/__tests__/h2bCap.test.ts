import { describe, expect, it } from "vitest";

import type { PolicyNotice } from "@/lib/db/policyNotices";
import { h2bCapYears } from "../h2bCap";

/** The feed's own rows, as USCIS and the Federal Register worded them. */
const n = (publicationDate: string, title: string, abstract: string, source: PolicyNotice["source"] = "uscis-news") =>
  ({ publicationDate, title, abstract, source, status: null, url: `https://example.gov/${publicationDate}` }) as PolicyNotice;

const FEED = [
  n("2026-12-11", "Exercise of Time-Limited Authority To Increase the Fiscal Year 2027 Numerical Limitation for the H-2B Temporary Nonagricultural Worker Program", "exercising time-limited Fiscal Year 2027 authority to issue up to, but not more than, 64,716 additional visas for the fiscal year.", "federal-register"),
  n("2026-12-07", "OFLC Announces Webinar on the Process for Filing H-2B Applications in FY 2027", "a webinar", "oflc"),
  n("2026-09-11", "USCIS Reaches H-2B Cap for First Half of FY 2027", "received enough petitions to meet the H-2B cap for the first half of fiscal year (FY) 2027."),
  n("2026-04-29", "Cap Reached for Second Allocation of Returning Worker H-2B Visas for Fiscal Year 2026", "reach the cap for the additional 27,736 H-2B visas made available for the second allocation of returning workers for fiscal year 2026 with start dates from April 1 to April 30, 2026, under the rule."),
  n("2026-03-20", "USCIS Reaches H-2B Cap for Second Half of FY 2026 and Filing Dates Now Available for Supplemental Visa Allocations", "enough petitions to meet the H-2B statutory cap for the second half of fiscal year 2026."),
  n("2025-01-10", "Cap Reached for Additional Returning Worker H-2B Visas for the First Half of FY 2025", "the additional 20,716 H-2B visas made available for returning workers for the first half of fiscal year 2025 with start dates on or before March 31, 2025, under the rule."),
  n("2024-11-27", "DHS, DOL Make Nearly 65,000 Additional H-2B Visas Available for Fiscal Year 2025", "making available an additional 64,716 H-2B temporary nonagricultural worker visas for fiscal year (FY) 2025."),
];

describe("the H-2B cap from USCIS's notices", () => {
  it("reads each year's parts, their counts and start dates, the newest first, and leaves other notices out", () => {
    const got = h2bCapYears(FEED).map((y) => [y.fiscalYear, y.events.map((e) => [e.day, e.part, e.visas, e.starts])]);
    expect(got).toEqual([
      [2027, [["2026-12-11", "added", 64716, null], ["2026-09-11", "first-half", null, null]]],
      [2026, [["2026-04-29", "supplement", 27736, "from April 1 to April 30, 2026"], ["2026-03-20", "second-half", null, null]]],
      [2025, [["2025-01-10", "supplement", 20716, "on or before March 31, 2025"], ["2024-11-27", "added", 64716, null]]],
    ]);
  });
});
