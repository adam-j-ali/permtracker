import { describe, expect, it } from "vitest";

import { workVisaDeadlines } from "./workVisaDeadlines";

// Every date is worked by hand from the rules cited in calculators/h1b.ts and h2.ts.

const types = (list: { type: string }[]) => list.map((d) => d.type);

describe("an H-1B case's dates", () => {
  it("lists each filing's opening day until it's filed, the stay's end, the extension's opening and the six years", () => {
    const list = workVisaDeadlines(
      { caseType: "h1b", lcaStartDate: "2027-10-01", h1bStartDate: "2027-10-01", h1bEndDate: "2030-09-30", h1bFirstStatusDate: "2027-10-01", h1bRecapturedDays: 10 },
      "2027-01-15",
    );
    expect(list).toEqual([
      { type: "lca_filing_opens", label: "LCA filing opens", date: "2027-04-01", daysUntil: 76 },
      { type: "h1b_petition_filing_opens", label: "H-1B petition filing opens", date: "2027-04-01", daysUntil: 76 },
      { type: "h1b_extension_filing_opens", label: "H-1B extension filing opens", date: "2030-04-01", daysUntil: 1172 },
      { type: "h1b_stay_ends", label: "H-1B stay ends", date: "2030-09-30", daysUntil: 1354 },
      { type: "h1b_six_years_end", label: "Six years in H-1B end", date: "2033-10-10", daysUntil: 2460 },
    ]);
  });

  it("drops a filing's opening once it's filed, and a day that has passed", () => {
    const list = workVisaDeadlines(
      { caseType: "h1b", lcaStartDate: "2027-10-01", lcaFilingDate: "2027-04-02", h1bStartDate: "2027-10-01", h1bFilingDate: "2027-04-10", h1bEndDate: "2027-06-01" },
      "2027-07-01",
    );
    expect(list).toEqual([]);
  });

  it("keeps an opening that has passed while nothing is filed: the window is open now", () => {
    const list = workVisaDeadlines({ caseType: "h1b", h1bStartDate: "2027-10-01" }, "2027-05-01");
    expect(list).toEqual([{ type: "h1b_petition_filing_opens", label: "H-1B petition filing opens", date: "2027-04-01", daysUntil: -30 }]);
  });
});

describe("an H-2 case's dates", () => {
  it("gives an H-2B case its application window until the application is filed", () => {
    const list = workVisaDeadlines({ caseType: "h2b", h2DateOfNeed: "2027-04-01", h2RecruitmentReportDue: "2027-02-20" }, "2026-12-15");
    expect(list).toEqual([
      { type: "h2_application_opens", label: "H-2B application window opens", date: "2027-01-01", daysUntil: 17 },
      { type: "h2_application_closes", label: "H-2B application window closes", date: "2027-01-16", daysUntil: 32 },
      { type: "h2_recruitment_report_due", label: "Recruitment report due", date: "2027-02-20", daysUntil: 67 },
    ]);
    expect(types(workVisaDeadlines({ caseType: "h2b", h2DateOfNeed: "2027-04-01", h2ApplicationDate: "2027-01-05" }, "2026-12-15"))).toEqual([]);
  });

  it("gives an H-2A case its job order window and application day, each until it's done", () => {
    const list = workVisaDeadlines({ caseType: "h2a", h2DateOfNeed: "2027-04-01", h2FirstStatusDate: "2025-04-01" }, "2027-01-01");
    expect(list).toEqual([
      { type: "h2_job_order_opens", label: "H-2A job order window opens", date: "2027-01-16", daysUntil: 15 },
      { type: "h2_job_order_closes", label: "H-2A job order window closes", date: "2027-01-31", daysUntil: 30 },
      { type: "h2a_application_due", label: "H-2A application due", date: "2027-02-15", daysUntil: 45 },
      { type: "h2_three_years_end", label: "Three years in H-2 end", date: "2028-03-31", daysUntil: 455 },
    ]);
    expect(types(workVisaDeadlines({ caseType: "h2a", h2DateOfNeed: "2027-04-01", h2JobOrderDate: "2027-01-20" }, "2027-01-01"))).toEqual([
      "h2a_application_due",
    ]);
  });
});

describe("any other case", () => {
  it("has none of these: a green card case, or a half-typed day", () => {
    expect(workVisaDeadlines({ lcaStartDate: "2027-10-01" }, "2027-01-01")).toEqual([]);
    expect(workVisaDeadlines({ caseType: "h1b", h1bStartDate: "2027-02-30" }, "2027-01-01")).toEqual([]);
  });
});
