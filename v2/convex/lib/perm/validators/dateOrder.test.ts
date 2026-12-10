/**
 * Every step's dates in their order, across every form a case holds: a decision, a receipt or a later step dated
 * before what it follows is refused. Three orders stay allowed because real cases take them: an I-140 filed after the
 * I-485 (a new employer's, under AC21 portability), an approval before a scheduled interview (USCIS approved and
 * cancelled it), and fingerprints after the interview (taken again).
 */
import { describe, expect, it } from "vitest";
import { mapToValidatorFormat, validateCase } from "../index";

const refused: [string, string, Record<string, unknown>][] = [
  ["pwdFilingDate", "pwdDeterminationDate", {}],
  ["eta9089FilingDate", "eta9089CertificationDate", {}],
  ["eta9089FilingDate", "eta9089DenialDate", {}],
  ["i140FilingDate", "i140ApprovalDate", {}],
  ["i140FilingDate", "i140DenialDate", {}],
  ["i140FilingDate", "i140ReceiptDate", {}],
  ["eta9089CertificationDate", "i140FilingDate", {}],
  ["i130FilingDate", "i130ApprovalDate", { caseBasis: "family" }],
  ["i130FilingDate", "i130DenialDate", { caseBasis: "family" }],
  ["i130FilingDate", "i130ReceiptDate", { caseBasis: "family" }],
  ["i130FilingDate", "i485FilingDate", { caseBasis: "family" }],
  ["i485FilingDate", "i485ApprovalDate", {}],
  ["i485FilingDate", "i485DenialDate", {}],
  ["i485FilingDate", "i485BiometricsDate", {}],
  ["eadFilingDate", "eadApprovalDate", {}],
  ["apFilingDate", "apApprovalDate", {}],
  ["i589FilingDate", "asylumInterviewDate", { caseBasis: "asylum" }],
  ["asylumInterviewDate", "asylumDecisionDate", { caseBasis: "asylum" }],
  ["i589FilingDate", "asylumDecisionDate", { caseBasis: "asylum" }],
  ["i485ApprovalDate", "cardReceivedDate", {}],
  ["visaIssuedDate", "usEntryDate", { greenCardPath: "consular" }],
];

const allowed: [string, string, Record<string, unknown>][] = [
  ["i140FilingDate", "i485FilingDate", {}],
  ["i485InterviewDate", "i485ApprovalDate", {}],
  ["i485BiometricsDate", "i485InterviewDate", {}],
];

const check = (early: string, late: string, extra: Record<string, unknown>) =>
  validateCase(mapToValidatorFormat({ employerName: "X", positionTitle: "Y", caseStatus: "pwd", ...extra, [early]: "2026-06-10", [late]: "2026-06-01" } as never));

describe("dates in their order", () => {
  it.each(refused)("refuses %s after %s", (early, late, extra) => {
    expect(check(early, late, extra).valid).toBe(false);
  });
  it.each(allowed)("allows %s after %s, as real cases do", (early, late, extra) => {
    expect(check(early, late, extra).valid).toBe(true);
  });
});
