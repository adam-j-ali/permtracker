import { describe, expect, it } from "vitest";

import { o1ExtensionInTime, o1PeriodLines, o1PeriodTooLong, o1WeekLines } from "@convex/lib/o1Road";
import { mapToValidatorFormat, validateCase } from "@convex/lib/perm";
import { withoutPersonalOnlyDetails } from "@convex/lib/perm/greenCard";
import { reconcileCase } from "@convex/lib/receiptReconcile";
import { caseRoadView, nowStepLabel, o1StepStates } from "@convex/lib/road/caseRoadView";
import { O1_ROAD } from "@convex/lib/road/steps";
import { classifyRoadNumber, ownRoadOfForm, picksFiledAs } from "@convex/lib/roadNumbers";
import { switchedDetailsRefused } from "@convex/lib/roadSwitches";
import { bestWindow, type StepFiguresPayload } from "@/lib/caseStepEstimates";
import { o1PostedTime } from "@/lib/caseStepFigures";
import { roadStepLines } from "@/lib/caseRoadView";
import { myCaseRoad } from "@/lib/myCase/road";
import type { UscisPosted } from "@/lib/uscisPosted";

// The person's own O-1: the I-129, its decision, the visa or change of status, the period on the approval notice. A
// period read as running when it has ended, or an extension counted that came too late, tells someone they can keep
// working when they can't. Expected days are counted separately (Python's date arithmetic), never by the code under test.
const o1 = (fields: Record<string, unknown> = {}) => ({ caseStatus: "i485" as const, caseBasis: "o1" as const, ...fields });
const states = (fields: Record<string, unknown> = {}) => O1_ROAD.map((s) => o1StepStates(o1(fields))[s.id]);
const day = (d: string) => d;

describe("the O-1 road's steps", () => {
  it("is the I-129, its decision, the visa or change of status, then the period", () => {
    expect(caseRoadView(o1()).map((s) => s.id)).toEqual(["o1Filed", "o1Decision", "o1Visa", "o1Period"]);
    expect(states()).toEqual(["now", "ahead", "ahead", "ahead"]);
    expect(states({ o1ReceiptNumber: "IOE0000000001" })).toEqual(["done", "now", "ahead", "ahead"]);
  });

  it("keeps the decision under way through a request for evidence, which sits beside it", () => {
    const rfe = { o1FilingDate: "2026-06-01", o1RfeIssuedDate: "2026-07-01" };
    expect(states(rfe)).toEqual(["done", "now", "ahead", "ahead"]);
    expect(caseRoadView(o1(rfe))[1]!.events).toEqual([{ label: "Evidence requested", date: "2026-07-01" }]);
    expect(caseRoadView(o1(rfe))[1]!.started).toBeNull();
  });

  it("is done with the visa at the approval on a change of status, and only once stamped at a consulate", () => {
    const approved = { o1FilingDate: "2026-06-01", o1ApprovalDate: "2026-08-01" };
    expect(states(approved)).toEqual(["done", "done", "now", "ahead"]);
    expect(states({ ...approved, o1StatusPath: "consular" })).toEqual(["done", "done", "now", "ahead"]);
    expect(states({ ...approved, o1StatusPath: "consular", o1VisaIssuedDate: "2026-09-01" })).toEqual(["done", "done", "done", "now"]);
    expect(states({ ...approved, o1StatusPath: "change" })).toEqual(["done", "done", "done", "now"]);
  });

  it("is in the period from its first day on, whether or not the visa's day was typed", () => {
    const at = (today: string, fields: Record<string, unknown>) =>
      O1_ROAD.map((s) => o1StepStates(o1({ o1ApprovalDate: "2026-08-01", ...fields }), () => today)[s.id]);
    const period = { o1ValidFromDate: "2026-08-15", o1ValidUntilDate: "2027-08-14" };
    expect(at("2026-08-14", period)).toEqual(["done", "done", "now", "ahead"]);
    expect(at("2026-08-15", period)).toEqual(["done", "done", "now", "now"]);
    expect(at("2027-08-15", period)).toEqual(["done", "done", "now", "now"]);
    // Only the last day typed: the page already says the person can work through it.
    expect(at("2026-08-15", { o1ValidUntilDate: "2027-08-14" })).toEqual(["done", "done", "now", "now"]);
    expect(at("2026-09-01", { ...period, o1DenialDate: "2026-08-20" })).toEqual(["done", "stopped", "ahead", "ahead"]);
  });

  it("stops at the decision on a denial, unless a later approval came", () => {
    const denied = { o1FilingDate: "2026-06-01", o1DenialDate: "2026-08-01" };
    expect(states(denied)).toEqual(["done", "stopped", "ahead", "ahead"]);
    expect(nowStepLabel(o1(denied))).toBe("I-129 denied");
    expect(states({ ...denied, o1ApprovalDate: "2026-10-01" }).slice(1, 2)).toEqual(["done"]);
  });

  it("counts an extension only when filed by the period's last day (8 CFR 214.2(o)(11))", () => {
    const inStatus = { o1ApprovalDate: "2026-02-01", o1StatusPath: "change", o1ValidFromDate: "2026-02-01", o1ValidUntilDate: "2029-01-31" };
    expect(o1ExtensionInTime({ ...inStatus, o1ExtensionFilingDate: "2029-01-31" })).toBe("2029-01-31");
    expect(o1ExtensionInTime({ ...inStatus, o1ExtensionFilingDate: "2029-02-01" })).toBeNull();
    expect(states({ ...inStatus, o1ExtensionFilingDate: "2029-01-31" })).toEqual(["done", "done", "done", "done"]);
    expect(nowStepLabel(o1({ ...inStatus, o1ExtensionFilingDate: "2029-01-31" }))).toBe("Extension filed");
    expect(states({ ...inStatus, o1ExtensionFilingDate: "2029-02-01" })).toEqual(["done", "done", "done", "now"]);
  });

  it("puts the case page's steps in the same states as the road", () => {
    const fields = { o1FilingDate: "2026-06-01", o1ApprovalDate: "2026-08-01", o1StatusPath: "change" };
    const page = myCaseRoad(o1(fields));
    expect(page.steps.map((s) => s.key)).toEqual(O1_ROAD.map((s) => s.id));
    expect(page.steps.map((s) => s.state)).toEqual(states(fields));
  });
});

describe("the O-1 period", () => {
  const period = { o1ValidFromDate: "2026-02-01", o1ValidUntilDate: "2029-01-31" };

  it("says work stops at the period's last day and the extension is due by it, and that it ended once past", () => {
    expect(o1PeriodLines(period, "2027-05-01", day).slice(0, 2)).toEqual([
      "You can work on your O-1 through 2029-01-31, the last day of the period on your approval notice.",
      "USCIS generally takes an extension only while the petition is still valid, so it has to be filed by 2029-01-31. Each extension is for up to 1 year.",
    ]);
    expect(o1PeriodLines(period, "2029-01-31", day)[0]).toBe("You can work on your O-1 through 2029-01-31, the last day of the period on your approval notice.");
    expect(o1PeriodLines(period, "2029-02-01", day)).toEqual(["Your O-1 period ended 2029-01-31."]);
    expect(o1PeriodLines(period, "2026-01-15", day)[0]).toBe("Your O-1 period runs from 2026-02-01 through 2029-01-31. You can work on it only within those days.");
    expect(o1PeriodLines({}, "2027-05-01", day)).toEqual([]);
  });

  it("words the same days for the person managing the case", () => {
    expect(o1PeriodLines(period, "2027-05-01", day, true).slice(0, 2)).toEqual([
      "The client can work on the O-1 through 2029-01-31, the last day of the period on the approval notice.",
      "USCIS generally takes an extension only while the petition is still valid, so it has to be filed by 2029-01-31. Each extension is for up to 1 year.",
    ]);
    expect(o1PeriodLines(period, "2029-02-01", day, true)).toEqual(["The client's O-1 period ended 2029-01-31."]);
    const long = { o1ValidFromDate: "2026-02-01", o1ValidUntilDate: "2030-01-31", o1ExtensionFilingDate: "2027-01-05" };
    for (const [c, today] of [[period, "2026-01-15"], [period, "2027-05-01"], [long, "2027-05-01"]] as const) {
      expect(o1PeriodLines(c, today, day, true).join(" ")).not.toMatch(/\byou/i);
    }
  });

  it("names a period longer than 3 years (8 CFR 214.2(o)(6)(iii)(A)), and never a real one", () => {
    expect(o1PeriodTooLong({ o1ValidFromDate: "2026-02-01", o1ValidUntilDate: "2029-02-01" })).toBe(false);
    expect(o1PeriodTooLong({ o1ValidFromDate: "2026-02-01", o1ValidUntilDate: "2029-02-02" })).toBe(true);
    // A February 29 is counted on March 1 in a year without one.
    expect(o1PeriodTooLong({ o1ValidFromDate: "2028-02-29", o1ValidUntilDate: "2031-03-01" })).toBe(false);
    expect(o1PeriodTooLong({ o1ValidUntilDate: "2040-01-01" })).toBe(false);
  });

  it("puts the period's end in the Monday email six months ahead, until an extension is filed in time", () => {
    expect(o1WeekLines(period, "2028-08-03", day)).toEqual([]);
    expect(o1WeekLines(period, "2028-08-04", day)).toEqual(["Your O-1 period ends 2029-01-31. An extension has to be filed by then."]);
    expect(o1WeekLines(period, "2029-02-01", day)).toEqual([]);
    expect(o1WeekLines({ ...period, o1ExtensionFilingDate: "2028-10-01" }, "2028-12-01", day)).toEqual([]);
  });
});

describe("the I-129's estimate", () => {
  // Shaped as USCIS's December 9 2026 posting: O petitions at Service Center Operations, 16 months.
  const posted: UscisPosted = {
    published: "2026-12-09",
    postings: ["2026-12-09"],
    longestGapDays: 40,
    project: "",
    series: [],
    newest: [
      { form: "I-129", subtype: "137-O", office: "SCD", posted: 16, postedText: null, requestDate: null, label: "O - Extraordinary ability", officeLabel: "Service Center Operations (SCOPS)" },
      { form: "I-129", subtype: "137-P", office: "SCD", posted: 13.5, postedText: null, requestDate: null, label: "P - Athletes, artists, and entertainers", officeLabel: "Service Center Operations (SCOPS)" },
    ],
  };
  const none = { official: null, measured: null, community: null };
  const steps = { i485: none, ead: none, i821: none, tpsEad: none, i140: none, i821d: none, dacaEad: none, n400: none, o1: none };
  const figures = { steps, o1: o1PostedTime(posted, "2026-12-13"), unreadable: [] } as StepFiguresPayload;

  it("reads USCIS's O row, never another I-129 row", () => {
    expect(figures.o1?.min).toBe(16);
  });

  it("dates the decision from the filing by the posted time, and not once decided", () => {
    // 16 months of 30.44 days: 487 days after the filing.
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-01-05" }, "2026-12-14")).toMatchObject({ from: "2027-05-07", to: "2027-05-07", basis: "posted" });
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-01-05", o1ApprovalDate: "2026-06-01" }, "2026-12-14")).toBeNull();
  });

  it("with premium processing, counts 15 business days, from the answer after a request for evidence", () => {
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-12-01", o1Premium: "yes" }, "2026-12-14")).toMatchObject({ from: "2026-12-01", to: "2026-12-22", basis: "premium" });
    // A request with no answer stops the clock: nothing dates it.
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-11-02", o1Premium: "yes", o1RfeIssuedDate: "2026-11-20" }, "2026-12-14")).toBeNull();
    // Dec 24 2026 (closed by Executive Order 14444), Christmas and New Year's Day aren't business days.
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-11-02", o1Premium: "yes", o1RfeIssuedDate: "2026-11-20", o1RfeResponseDate: "2026-12-10" }, "2026-12-14"))
      .toMatchObject({ from: "2026-12-10", to: "2027-01-05", basis: "premium" });
    // A premium day already past says nothing.
    expect(bestWindow("o1", figures, { o1FilingDate: "2026-11-02", o1Premium: "yes" }, "2026-12-14")).toBeNull();
  });

  it("says the window under the decision while it's where the person is", () => {
    expect(roadStepLines(figures, o1({ o1FilingDate: "2026-01-05" }), day, "2026-12-22")).toEqual({ o1Decision: "By USCIS's posted time (as of 2026-12-09), 8 in 10 are decided by 2027-05-07." });
  });
});

describe("an O-1 petition's receipt", () => {
  it("lands on the O-1 road when picked as one, and an I-129 alone stays the H-1B's", () => {
    expect(classifyRoadNumber("IOE0000000001", "I-129 O-1")).toEqual({ kind: "receipt", field: "o1ReceiptNumber", value: "IOE0000000001", form: "I-129 O-1" });
    expect(classifyRoadNumber("IOE0000000001", "I-129")).toMatchObject({ kind: "visaReceipt", field: "h1bReceiptNumber" });
    expect(ownRoadOfForm("I-129 O-1")).toBe("o1");
    // A receipt our records know only as an I-129 is asked about: the H-1B's petition or an O-1's.
    expect(picksFiledAs("I-129")).toEqual(["I-129 O-1", "I-129"]);
  });

  it("is never flagged for being an I-129, takes USCIS's received day, and never moves onto a green card step", () => {
    const fact = { receipt: "IOE0000000001", form: "I-129", status: "Case Was Received", receivedOn: "2026-06-01", checkedAt: 1 };
    const r = reconcileCase(o1({ o1ReceiptNumber: "IOE0000000001" }), fact, { correct: true });
    expect(r.patch).toMatchObject({ o1FilingDate: "2026-06-01" });
    expect(r.notices.map((n) => n.title)).toEqual(["I-129 dates filled in"]);
    // An I-129 typed on a green card road's I-140 step is flagged where it is, never moved to the O-1's field.
    const g = reconcileCase({ caseStatus: "i140", i140ReceiptNumber: "IOE0000000001" }, fact, { correct: true });
    expect(g.patch).not.toHaveProperty("o1ReceiptNumber");
    expect(g.notices.map((n) => n.title)).toEqual(["Check this receipt number"]);
  });
});

describe("an O-1 case's privacy and its saves", () => {
  it("never reaches the assistant: its fields and that it's an O-1 case are left out", () => {
    expect(withoutPersonalOnlyDetails({ caseBasis: "o1", o1ReceiptNumber: "IOE0000000001", o1ValidUntilDate: "2029-01-31", employerName: "Acme" })).toEqual({ employerName: "Acme" });
  });

  it("keeps nothing while O1_ROAD is off, and takes a clear", () => {
    const off = { tps: true, daca: true, n400: true, o1: false };
    expect(switchedDetailsRefused({ o1ValidUntilDate: "2029-01-31" }, off)[0]).toMatch(/^\[V-O1-01\] o1:/);
    expect(switchedDetailsRefused({ caseBasis: "o1" }, off)).toHaveLength(1);
    expect(switchedDetailsRefused({ o1ValidUntilDate: null, o1ReceiptNumber: "" }, off)).toEqual([]);
  });

  it("refuses a decision that hasn't come, a period that ends before it starts, and an answer before the request", () => {
    const codes = (extra: Record<string, unknown>) =>
      validateCase(mapToValidatorFormat({ caseBasis: "o1", o1FilingDate: "2026-06-01", ...extra } as never), { today: "2026-12-14" }).errors.map((e) => e.ruleId);
    expect(codes({ o1ApprovalDate: "2027-01-05" })).toContain("V-DT-02");
    expect(codes({ o1ValidFromDate: "2027-02-01", o1ValidUntilDate: "2027-01-31" })).toContain("V-O1-05");
    expect(codes({ o1RfeIssuedDate: "2026-07-01", o1RfeResponseDate: "2026-06-30" })).toContain("V-O1-03");
    expect(codes({ o1ApprovalDate: "2026-08-01", o1ValidFromDate: "2026-08-01", o1ValidUntilDate: "2029-07-31" })).toEqual([]);
  });
});

describe("a request for evidence on a case whose kind stays with the person", () => {
  const entry = { id: "r1", form: "I-129", title: "O-1 evidence", description: "awards", notes: "O-1", receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1 };

  it("reaches the assistant as its dates alone, since its form and words name the kind, and never when it's on the case's own filing", () => {
    const read = withoutPersonalOnlyDetails({ caseBasis: "o1" as const, rfeEntries: [entry, { ...entry, form: "I-485" }] });
    expect(read).toEqual({ rfeEntries: [{ id: "r1", receivedDate: "2026-12-01", responseDueDate: "2027-02-23", createdAt: 1 }] });
    // An employment case keeps its own.
    expect(withoutPersonalOnlyDetails({ caseBasis: "employment" as const, rfeEntries: [entry] }).rfeEntries).toEqual([entry]);
  });
});
