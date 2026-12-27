import { describe, expect, it } from "vitest";

import { shortDate, longDate } from "@convex/lib/months";
import { auditLetterDue } from "@convex/lib/perm/deadlines/auditAnswer";
import { SUPERVISED_ANSWER_DAYS } from "@convex/lib/perm/deadlines/dolReviewDeadlines";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { calculateBalcaRequestDeadline, calculateDenialReviewDeadline } from "@/lib/perm";

import { permRows, type PermFacts } from "../permRows";

const TODAY = "2026-12-27";
const FILED: PermFacts = { eta9089FilingDate: "2026-01-21" };
const said = (c: PermFacts, today = TODAY) => permRows({ ...FILED, ...c }, today).map((r) => [r.subject, r.said]);

describe("what a person's own PERM step says of its rarer days", () => {
  it("says nothing of a PERM that had none", () => {
    expect(permRows(FILED, TODAY)).toEqual([]);
  });

  it("gives an audit's answer day by the deadline rules, until it's answered or DOL decides", () => {
    const eta9089AuditDate = "2026-12-07";
    const counted = shortDate(auditLetterDue(eta9089AuditDate));
    expect(said({ eta9089AuditDate })).toEqual([["audit", `Letter Dec 7, 2026. Answer due ${counted}.`]]);
    expect(said({ eta9089AuditDate, eta9089AuditDueDate: "2027-01-20" })).toEqual([["audit", "Letter Dec 7, 2026. Answer due Jan 20, 2027."]]);
    expect(said({ eta9089AuditDate }, addDaysToISO(auditLetterDue(eta9089AuditDate), 1))).toEqual([["audit", `Letter Dec 7, 2026. Answer was due ${counted}.`]]);
    expect(said({ eta9089AuditDate, eta9089AuditResponseDate: "2026-12-20" })).toEqual([["audit", "Letter Dec 7, 2026. Answered Dec 20, 2026."]]);
    expect(said({ eta9089AuditDate, eta9089CertificationDate: "2026-12-22" })).toEqual([["audit", "Letter Dec 7, 2026."]]);
  });

  it("gives each question its own row and box, and says a letter kept twice once", () => {
    const eta9089AuditDate = "2026-12-07";
    const audit = { receivedDate: "2026-12-08", responseDueDate: auditLetterDue(eta9089AuditDate) };
    const other = { receivedDate: "2026-12-21", responseDueDate: "2027-01-20" };
    const rows = permRows({ ...FILED, eta9089AuditDate, rfiEntries: [audit, other] }, TODAY);
    expect(rows.map((r) => r.field)).toEqual(["eta9089AuditDate", "rfiEntries.1.receivedDate"]);
    expect(rows[1]!.said).toBe("Asked Dec 21, 2026. Answer due Jan 20, 2027.");
    expect(said({ rfiEntries: [other], eta9089CertificationDate: "2026-12-26" })).toEqual([["questions", "Asked Dec 21, 2026."]]);
  });

  it("gives the last day to ask for each review after a denial", () => {
    const eta9089DenialDate = "2026-12-17";
    expect(said({ eta9089DenialDate })[0]![1]).toContain(`until ${longDate(calculateDenialReviewDeadline(eta9089DenialDate))}, in 20 days,`);
    expect(said({ eta9089DenialDate: "2026-09-18" })[0]![1]).toContain(`was ${longDate(calculateDenialReviewDeadline("2026-09-18"))}`);
    const kept = { eta9089DenialDate: "2026-11-01", eta9089ReconsiderationDate: "2026-11-10", eta9089ReconsiderationDeniedDate: "2026-12-20" };
    expect(said(kept)[0]![1]).toContain(`until ${longDate(calculateBalcaRequestDeadline(kept.eta9089ReconsiderationDeniedDate))}`);
    expect(said({ ...kept, eta9089BalcaRequestDate: "2026-12-22" })[0]![1]).toBe("Waiting on BALCA's decision.");
  });

  it("gives supervised recruitment's next day", () => {
    const supervisedNoticeDate = "2026-12-12";
    const inDays = (day: string) => shortDate(addDaysToISO(day, SUPERVISED_ANSWER_DAYS));
    expect(said({ supervisedNoticeDate })).toEqual([["supervised", `Letter Dec 12, 2026. Draft ad due ${inDays(supervisedNoticeDate)}.`]]);
    expect(said({ supervisedNoticeDate, supervisedAdSentDate: "2026-12-15" })).toEqual([["supervised", "Letter Dec 12, 2026. Draft ad sent Dec 15, 2026."]]);
    expect(said({ supervisedNoticeDate, supervisedAdSentDate: "2026-12-15", supervisedReportAskedDate: "2026-12-20" })).toEqual([["supervised", `Letter Dec 12, 2026. Report due ${inDays("2026-12-20")}.`]]);
  });
});
