import { describe, expect, it } from "vitest";

import { buildDeadlineInput, type LooseDeadlineCaseData } from "./buildDeadlineInput";
import { extractActiveDeadlines, extractReminderDeadlines } from "./extractActiveDeadlines";

/**
 * USCIS's last day on a premium case, in the deadline list. The days are counted by hand from 8 CFR 106.4(e): 15
 * business days from Mon Nov 23 2026 is Tue Dec 15 2026 (Thanksgiving left out), 30 is Fri Jan 8 2027 (Dec 24, closed
 * by Executive Order 14444, Christmas and New Year's Day left out too). An H-2A petition isn't one 106.4(c) lists.
 */
const premiumOf = (c: LooseDeadlineCaseData, today: string) => extractActiveDeadlines(buildDeadlineInput(c), today).filter((d) => d.type === "premium_action_due");

const O1: LooseDeadlineCaseData = { caseBasis: "o1", o1Premium: "yes", o1FilingDate: "2026-11-23", caseStatus: "i140" };
const H1B: LooseDeadlineCaseData = { caseType: "h1b", h1bFilingDate: "2026-11-02", premiumStartDate: "2026-11-23" };
const OPT: LooseDeadlineCaseData = { caseBasis: "opt", premiumStartDate: "2026-11-23" };

describe("USCIS's premium day on each form", () => {
  it("names the form the clock is on and the day it ends", () => {
    expect(premiumOf(O1, "2026-12-01")).toEqual([
      expect.objectContaining({ date: "2026-12-15", daysUntil: 14, label: "USCIS acts on the premium I-129 by", premiumForm: "I-129" }),
    ]);
    expect(premiumOf(H1B, "2026-12-01")).toEqual([expect.objectContaining({ date: "2026-12-15", label: "USCIS acts on the premium I-129 by", premiumForm: "I-129" })]);
    expect(premiumOf({ caseType: "h2b", premiumStartDate: "2026-11-23" }, "2026-12-01")).toHaveLength(1);
    expect(premiumOf(OPT, "2026-12-16")).toEqual([expect.objectContaining({ date: "2027-01-08", label: "USCIS acts on the premium I-765 by", premiumForm: "I-765" })]);
  });

  it("leaves the I-140's as it was, with no form beside its name", () => {
    const [d] = premiumOf({ i140PremiumProcessing: true, i140ReceiptDate: "2026-11-23" }, "2026-12-01");
    expect(d).toMatchObject({ date: "2026-12-15", label: "USCIS acts on the premium I-140 by" });
    expect(d).not.toHaveProperty("premiumForm");
  });

  it("is USCIS's to meet: gone once it passes, never an overdue task, and never in a reminder list", () => {
    for (const c of [O1, H1B, OPT]) {
      expect(premiumOf(c, "2027-01-09")).toEqual([]);
      expect(extractReminderDeadlines(c).map((d) => d.type)).not.toContain("premium_action_due");
    }
    expect(premiumOf(H1B, "2026-12-15")).toEqual([expect.objectContaining({ daysUntil: 0 })]);
  });

  it("has none while a request for evidence waits, after the decision, or on a closed or deleted case", () => {
    const asked = { id: "r1", form: "I-129" as const, receivedDate: "2026-12-07", responseDueDate: "2027-03-01", createdAt: 0 };
    expect(premiumOf({ ...H1B, rfeEntries: [asked] }, "2026-12-08")).toEqual([]);
    expect(premiumOf({ ...O1, o1RfeIssuedDate: "2026-12-07" }, "2026-12-08")).toEqual([]);
    expect(premiumOf({ ...H1B, h1bApprovalDate: "2026-12-07" }, "2026-12-08")).toEqual([]);
    for (const c of [O1, H1B, OPT]) {
      expect(premiumOf({ ...c, caseStatus: "closed" }, "2026-12-01")).toEqual([]);
      expect(premiumOf({ ...c, deletedAt: 1 }, "2026-12-01")).toEqual([]);
    }
  });

  it("has none on an H-2A, on an EB-5's I-526, or on a case that never said premium began", () => {
    expect(premiumOf({ caseType: "h2a", premiumStartDate: "2026-11-23" }, "2026-12-01")).toEqual([]);
    expect(premiumOf({ ebCategory: "EB-5", i140PremiumProcessing: true, i140ReceiptDate: "2026-11-23" }, "2026-12-01")).toEqual([]);
    expect(premiumOf({ ...H1B, premiumStartDate: null }, "2026-12-01")).toEqual([]);
    expect(premiumOf({ ...O1, o1Premium: "no" }, "2026-12-01")).toEqual([]);
  });

  it("moves with the day it counts from: a changed start, a new period after the answer", () => {
    expect(premiumOf({ ...O1, premiumStartDate: "2026-12-14" }, "2026-12-15")[0]?.date).toBe("2027-01-07");
    const answered = { id: "r1", form: "I-129" as const, receivedDate: "2026-12-07", responseDueDate: "2027-03-01", responseSubmittedDate: "2026-12-14", createdAt: 0 };
    expect(premiumOf({ ...H1B, rfeEntries: [answered] }, "2026-12-15")[0]?.date).toBe("2027-01-07");
  });
});
