import { describe, expect, it } from "vitest";

import { h1bEndsWhileI140Waits, workVisaDeadlines } from "./workVisaDeadlines";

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

  it("lists none of the petition's days once USCIS denies it: not the stay it asked for, an extension or a request; the six years stay", () => {
    const denied = {
      caseType: "h1b", h1bFilingDate: "2027-04-10", h1bStartDate: "2027-10-01", h1bEndDate: "2030-09-30", h1bFirstStatusDate: "2025-10-01",
      premiumStartDate: "2027-05-20", h1bDenialDate: "2027-06-01",
      rfeEntries: [{ id: "rfe_1", form: "I-129", receivedDate: "2027-05-03", responseDueDate: "2027-07-24" }],
    } as const;
    expect(workVisaDeadlines(denied, "2027-06-02").map((d) => [d.type, d.date])).toEqual([["h1b_six_years_end", "2031-09-30"]]);
    expect(types(workVisaDeadlines({ ...denied, h1bApprovalDate: "2027-06-20", rfeEntries: [] }, "2027-06-21"))).toContain("h1b_stay_ends");
  });

  it("keeps an opening that has passed while nothing is filed: the window is open now", () => {
    const list = workVisaDeadlines({ caseType: "h1b", h1bStartDate: "2027-10-01" }, "2027-05-01");
    expect(list).toEqual([{ type: "h1b_petition_filing_opens", label: "H-1B petition filing opens", date: "2027-04-01", daysUntil: -30 }]);
  });
});

describe("an H-1B or H-2 case once the stay or the job is ending", () => {
  const h1b = { caseType: "h1b", h1bFilingDate: "2027-04-10", h1bEndDate: "2030-09-30" } as const;
  const days = (c: Parameters<typeof workVisaDeadlines>[0], today: string) => workVisaDeadlines(c, today).map((d) => [d.type, d.date]);

  it("counts 240 days of work from the stay's last day for an extension filed in time, that day included", () => {
    // Python: date(2030, 9, 30) + 239 days is May 27 2031.
    const filed = { ...h1b, h1bExtensionFilingDate: "2030-09-30" };
    expect(days(filed, "2030-09-30")).toEqual([["h1b_stay_ends", "2030-09-30"], ["h1b_extension_work_ends", "2031-05-27"]]);
    expect(days(filed, "2031-05-27")).toEqual([["h1b_extension_work_ends", "2031-05-27"]]);
    expect(days(filed, "2031-05-28")).toEqual([]);
  });

  it("gives no work days to an extension filed late, denied, or filed for the stay before this one", () => {
    expect(days({ ...h1b, h1bExtensionFilingDate: "2030-10-01" }, "2030-10-02")).toEqual([]);
    expect(days({ ...h1b, h1bExtensionFilingDate: "2030-09-01", h1bDenialDate: "2030-10-02" }, "2030-10-02")).toEqual([]);
    expect(days({ ...h1b, h1bExtensionFilingDate: "2027-09-01" }, "2030-01-02")).toEqual([["h1b_extension_filing_opens", "2030-04-01"], ["h1b_stay_ends", "2030-09-30"]]);
  });

  it("ends the grace period 60 days after the job's last day, or with the stay when that's sooner", () => {
    // Python: date(2029, 3, 1) + 60 days is Apr 30 2029.
    expect(days({ ...h1b, h1bJobEndedDate: "2029-03-01" }, "2029-04-30")[0]).toEqual(["work_visa_grace_ends", "2029-04-30"]);
    expect(types(workVisaDeadlines({ ...h1b, h1bJobEndedDate: "2029-03-01" }, "2029-05-01"))).not.toContain("work_visa_grace_ends");
    expect(days({ ...h1b, h1bJobEndedDate: "2030-09-01" }, "2030-09-02")).toContainEqual(["work_visa_grace_ends", "2030-09-30"]);
    expect(days({ caseType: "h2b", h2ApplicationDate: "2027-01-05", h2EndDate: "2027-11-30", h2JobEndedDate: "2027-06-01" }, "2027-06-02")).toEqual([["work_visa_grace_ends", "2027-07-31"]]);
  });

  it("says no grace day while the stay's end isn't on the case: it could be the sooner one", () => {
    expect(days({ caseType: "h1b", h1bFilingDate: "2027-04-10", h1bJobEndedDate: "2029-03-01" }, "2029-03-02")).toEqual([]);
  });
});

/** A request for evidence on the I-129 (8 CFR 103.2(b)(8)(iv)): due the day its notice prints, never a day worked out. */
const RFE = { id: "rfe_1", form: "I-129", receivedDate: "2027-05-03", responseDueDate: "2027-07-24", createdAt: 1 } as const;

describe("a request for evidence on the I-129", () => {
  const h1b = { caseType: "h1b", lcaFilingDate: "2027-04-02", h1bFilingDate: "2027-04-10" } as const;

  it("is due the day its notice prints, a Saturday kept as it is", () => {
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [RFE] }, "2027-07-01")).toEqual([
      { type: "rfe_due", label: "I-129 RFE response due", date: "2027-07-24", daysUntil: 23, entryId: "rfe_1", requestForm: "I-129" },
    ]);
  });

  it("stays listed once its day has passed: an answer not sent is a real miss", () => {
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [RFE] }, "2027-07-30").map((d) => [d.type, d.daysUntil])).toEqual([["rfe_due", -6]]);
  });

  it("ends with the answer, moves with a changed notice, and is nothing without a due day", () => {
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [{ ...RFE, responseSubmittedDate: "2027-06-20" }] }, "2027-07-01")).toEqual([]);
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [{ ...RFE, responseDueDate: "2028-01-02" }] }, "2027-12-30").map((d) => [d.date, d.daysUntil])).toEqual([["2028-01-02", 3]]);
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [{ ...RFE, responseDueDate: "" }] }, "2027-07-01")).toEqual([]);
    expect(workVisaDeadlines({ ...h1b, rfeEntries: [{ ...RFE, responseDueDate: "2027-02-30" }] }, "2027-07-01")).toEqual([]);
  });

  it("belongs to the I-129 alone: an entry on a form the case can't have is never its deadline", () => {
    for (const form of ["I-140", "I-485", "I-765", undefined] as const) {
      expect(workVisaDeadlines({ ...h1b, rfeEntries: [{ ...RFE, form }] }, "2027-07-01")).toEqual([]);
    }
    expect(workVisaDeadlines({ rfeEntries: [RFE] }, "2027-07-01")).toEqual([]);
  });

  it("is an H-2 petition's too: the same form", () => {
    expect(workVisaDeadlines({ caseType: "h2b", h2ApplicationDate: "2027-01-05", h2PetitionFilingDate: "2027-04-10", rfeEntries: [RFE] }, "2027-07-01").map((d) => d.type)).toEqual(["rfe_due"]);
  });
});

describe("an H-2 case's dates", () => {
  it("gives an H-2B case its application window until the application is filed", () => {
    const list = workVisaDeadlines({ caseType: "h2b", h2DateOfNeed: "2027-04-01", h2RecruitmentReportDue: "2027-02-20" }, "2026-12-15");
    expect(list).toEqual([
      { type: "h2_application_opens", label: "Labor certification filing opens", date: "2027-01-01", daysUntil: 17 },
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

describe("DOL's notice of deficiency", () => {
  const due = (c: Parameters<typeof workVisaDeadlines>[0], today: string) =>
    workVisaDeadlines(c, today).filter((d) => d.type === "h2_deficiency_response_due").map((d) => [d.date, d.daysUntil]);

  it("gives an H-2B 10 business days from the notice's date and an H-2A 5 from the day it came", () => {
    // From Friday Dec 18 2026, past Christmas (Dec 25) and New Year's Day (Jan 1): Dec 21, 22, 23, 24, 28 is five,
    // then Dec 29, 30, 31, Jan 4, 5 is ten.
    expect(due({ caseType: "h2b", h2DeficiencyDate: "2026-12-18" }, "2026-12-18")).toEqual([["2027-01-05", 18]]);
    expect(due({ caseType: "h2a", h2DeficiencyDate: "2026-12-18" }, "2026-12-18")).toEqual([["2026-12-28", 10]]);
  });

  it("stays listed once late, and goes when the answer or the certification is in", () => {
    const c = { caseType: "h2a" as const, h2DeficiencyDate: "2026-12-18" };
    expect(due(c, "2026-12-30")).toEqual([["2026-12-28", -2]]);
    expect(due({ ...c, h2DeficiencyResponseDate: "2026-12-22" }, "2026-12-23")).toEqual([]);
    expect(due({ ...c, h2CertificationDate: "2027-01-10" }, "2027-01-11")).toEqual([]);
    expect(due({ caseType: "h1b", h2DeficiencyDate: "2026-12-18" }, "2026-12-18")).toEqual([]);
  });
});

describe("the appeal of DOL's decision on an H-2 application", () => {
  const due = (c: Parameters<typeof workVisaDeadlines>[0], today: string) =>
    workVisaDeadlines(c, today).filter((d) => d.type === "h2_appeal_due").map((d) => [d.date, d.daysUntil]);
  const c = { caseType: "h2a" as const, h2DenialDate: "2026-12-18" };

  it("is due 10 business days from the decision's date, for both kinds", () => {
    // From Friday Dec 18 2026: Dec 21, 22, 23, 24, 28, 29, 30, 31, Jan 4, 5 (Christmas and New Year's Day left out).
    expect(due(c, "2026-12-18")).toEqual([["2027-01-05", 18]]);
    expect(due({ ...c, caseType: "h2b" }, "2026-12-18")).toEqual([["2027-01-05", 18]]);
    expect(due({ ...c, caseType: "h1b" }, "2026-12-18")).toEqual([]);
  });

  it("stays listed once late, and goes with the appeal or a certification after the decision", () => {
    expect(due(c, "2027-01-07")).toEqual([["2027-01-05", -2]]);
    expect(due({ ...c, h2ReviewRequestDate: "2026-12-29" }, "2026-12-30")).toEqual([]);
    expect(due({ ...c, h2CertificationDate: "2027-01-04" }, "2027-01-04")).toEqual([]);
  });

  it("stays through a partial grant's petition until its last day", () => {
    const part = { ...c, h2CertificationDate: "2026-12-18", h2PetitionFilingDate: "2026-12-22" };
    expect(due(part, "2026-12-23")).toEqual([["2027-01-05", 13]]);
    expect(due(part, "2027-01-06")).toEqual([]);
  });

  it("ends the wait for an answer to a notice of deficiency", () => {
    const d = workVisaDeadlines({ ...c, h2DeficiencyDate: "2026-12-10" }, "2026-12-18");
    expect(d.map((x) => x.type)).not.toContain("h2_deficiency_response_due");
  });
});

describe("a CW-1 case's dates", () => {
  const cw1 = { caseType: "cw1", h2DateOfNeed: "2027-10-01", h2EndDate: "2028-09-30" } as const;

  it("opens the application 120 days before the date of need and names no last day (20 CFR 655.420(b)(1))", () => {
    expect(workVisaDeadlines(cw1, "2027-05-01")).toEqual([
      { type: "h2_application_opens", label: "Labor certification filing opens", date: "2027-06-03", daysUntil: 33 },
    ]);
  });

  it("answers a notice within 10 business days of its date, and appeals within 10 of the decision's (655.431, 655.461)", () => {
    const list = workVisaDeadlines({ ...cw1, h2ApplicationDate: "2027-06-10", h2DeficiencyDate: "2027-07-01" }, "2027-07-02");
    expect(list.map((d) => [d.type, d.date])).toEqual([["h2_deficiency_response_due", "2027-07-16"]]);
    const denied = workVisaDeadlines({ ...cw1, h2ApplicationDate: "2027-06-10", h2DenialDate: "2027-07-01" }, "2027-07-02");
    expect(denied.map((d) => [d.type, d.date])).toEqual([["h2_appeal_due", "2027-07-16"]]);
  });

  it("gives 30 days after the job ends, never past its own end, and no three-year limit (8 CFR 214.2(w)(7)(v), (18)(v))", () => {
    const on = { ...cw1, h2ApplicationDate: "2027-06-10", h2FirstStatusDate: "2027-10-01" };
    expect(workVisaDeadlines({ ...on, h2JobEndedDate: "2027-12-01" }, "2027-12-02").map((d) => [d.type, d.date])).toEqual([["work_visa_grace_ends", "2027-12-31"]]);
    expect(workVisaDeadlines({ ...on, h2JobEndedDate: "2028-09-20" }, "2028-09-21").map((d) => d.date)).toEqual(["2028-09-30"]);
  });
});

it("a case holding DOL's application number has no window left to file in", () => {
  expect(workVisaDeadlines({ caseType: "h2b", h2DateOfNeed: "2027-10-01", h2CaseNumber: "H-400-27190-123456" }, "2027-07-15")).toEqual([]);
});

it("an LCA number or an H-1B receipt says its filing was made", () => {
  const opens = (held: object) =>
    workVisaDeadlines({ caseType: "h1b", lcaStartDate: "2027-10-01", h1bStartDate: "2027-10-01", ...held }, "2027-01-15").map((d) => d.type);
  expect(opens({})).toEqual(["lca_filing_opens", "h1b_petition_filing_opens"]);
  expect(opens({ lcaCaseNumber: "I-200-27090-123456" })).toEqual(["h1b_petition_filing_opens"]);
  expect(opens({ lcaCaseNumber: "our file 14" })).toContain("lca_filing_opens");
  expect(opens({ h1bReceiptNumber: "IOE0000000011" })).toEqual(["lca_filing_opens"]);
});

it("a stay or an LCA that has begun was granted first, so its filing no longer opens", () => {
  const opens = (held: object, today: string) => workVisaDeadlines({ caseType: "h1b", ...held }, today).map((d) => d.type);
  const both = { lcaStartDate: "2027-10-01", h1bStartDate: "2027-10-01" };
  expect(opens(both, "2027-09-30")).toEqual(["lca_filing_opens", "h1b_petition_filing_opens"]);
  expect(opens(both, "2027-10-01")).toEqual([]);
  // The next LCA, for an extension, is still ahead while the stay runs.
  expect(opens({ lcaStartDate: "2030-10-01", h1bStartDate: "2027-10-01" }, "2028-01-15")).toEqual(["lca_filing_opens"]);
});

describe("an H-1B that ends while the I-140 waits (8 CFR 214.1(c)(4))", () => {
  const i140 = { i140FilingDate: "2026-06-01" };
  const at = (h1b: Record<string, string>, today = "2026-12-22", petition: Record<string, string> = i140) => h1bEndsWhileI140Waits({ h1bEndDate: "2027-03-31", ...h1b }, petition, today);

  it("speaks for an I-140 held by its receipt alone", () => {
    expect(at({}, "2026-12-22", { i140ReceiptNumber: "IOE0000000011" })).toEqual({ ends: "2027-03-31", ended: false });
    expect(at({}, "2026-12-22", { i140ReceiptDate: "2026-06-03" })).toEqual({ ends: "2027-03-31", ended: false });
    expect(at({}, "2026-12-22", { i140ReceiptNumber: "IOE0000000011", i140ApprovalDate: "2026-11-01" })).toBeNull();
  });

  it("speaks from the day the extension's window opens, and says when the stay is already over", () => {
    expect(at({})).toEqual({ ends: "2027-03-31", ended: false });
    expect(at({}, "2026-08-01")).toBeNull();
    expect(at({}, "2027-03-31")).toEqual({ ends: "2027-03-31", ended: false });
    expect(at({}, "2027-04-01")).toEqual({ ends: "2027-03-31", ended: true });
  });

  it("says nothing once an extension is filed on time, and still speaks of one filed late", () => {
    expect(at({ h1bExtensionFilingDate: "2027-01-05" }, "2027-02-01")).toBeNull();
    expect(at({ h1bExtensionFilingDate: "2027-04-02" }, "2027-04-05")).toEqual({ ends: "2027-03-31", ended: true });
  });

  it("says nothing with the I-140 decided or not filed yet, the H-1B denied, or a day that isn't real", () => {
    expect(at({}, "2026-12-22", { ...i140, i140ApprovalDate: "2026-07-01" })).toBeNull();
    expect(at({}, "2026-12-22", { ...i140, i140DenialDate: "2026-07-01" })).toBeNull();
    expect(at({}, "2026-12-22", { i140FilingDate: "2027-01-02" })).toBeNull();
    expect(at({}, "2026-12-22", {})).toBeNull();
    expect(at({ h1bDenialDate: "2026-07-01" })).toBeNull();
    expect(at({ h1bEndDate: "2027-02-31" })).toBeNull();
  });
});
