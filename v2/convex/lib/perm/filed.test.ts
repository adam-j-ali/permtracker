/**
 * A filing the case holds only by its number, its receipt day or its decision is a filing made: no deadline before it
 * stays on, and nothing closes the case as if it was never filed.
 */
import { describe, expect, it } from "vitest";

import { checkDeadlineViolations, mapCaseToEnforcementData } from "../deadlineEnforcementHelpers";
import { extractActiveDeadlines } from "./deadlines/extractActiveDeadlines";
import { buildDeadlineInput, type LooseDeadlineCaseData } from "./deadlines/buildDeadlineInput";
import { eta9089Filed, filedWithoutDay, i140Filed, i485Filed } from "./filed";

const TODAY = "2026-12-23";
const PERM_NUMBER = "G-100-26001-123456";
const WAGE_NUMBER = "P-100-26001-123456";
const RECEIPT = "IOE0000000011";

/** Recruitment done inside the wage determination, the filing window and the determination both past. */
const PAST = {
  employerName: "Acme",
  caseStatus: "recruitment",
  progressStatus: "working",
  pwdFilingDate: "2025-01-06",
  pwdDeterminationDate: "2025-09-02",
  pwdExpirationDate: "2026-06-30",
  jobOrderStartDate: "2026-03-02",
  jobOrderEndDate: "2026-04-02",
  sundayAdFirstDate: "2026-03-08",
  sundayAdSecondDate: "2026-03-15",
  noticeOfFilingStartDate: "2026-03-02",
  noticeOfFilingEndDate: "2026-03-17",
  recruitmentStartDate: "2026-03-02",
  recruitmentEndDate: "2026-04-02",
  filingWindowOpens: "2026-05-02",
  filingWindowCloses: "2026-08-29",
  recruitmentWindowCloses: "2026-07-30",
};

/** Certified, its 180 days to file the I-140 past. */
const CERTIFIED = {
  ...PAST,
  caseStatus: "eta9089",
  progressStatus: "approved",
  eta9089FilingDate: "2026-05-04",
  eta9089CertificationDate: "2026-05-20",
  eta9089ExpirationDate: "2026-11-15",
};

const violation = (c: object) => checkDeadlineViolations(mapCaseToEnforcementData(c as never), TODAY);
const kinds = (c: object) => extractActiveDeadlines(buildDeadlineInput(c as LooseDeadlineCaseData), TODAY).map((d) => d.type);

describe("the filings", () => {
  it("reads a number, a receipt day or a decision, and never a wage request's number or an office's reference", () => {
    expect(eta9089Filed({ caseNumber: PERM_NUMBER })).toBe(true);
    expect(eta9089Filed({ eta9089CaseNumber: PERM_NUMBER })).toBe(true);
    expect(eta9089Filed({ eta9089DenialDate: "2026-05-04" })).toBe(true);
    expect(eta9089Filed({ caseNumber: WAGE_NUMBER })).toBe(false);
    expect(eta9089Filed({ caseNumber: "ACME-2026-14" })).toBe(false);
    expect(i140Filed({ i140ReceiptNumber: RECEIPT })).toBe(true);
    expect(i140Filed({ i140ReceiptDate: "2026-06-01" })).toBe(true);
    expect(i140Filed({ i140ReceiptNumber: "" })).toBe(false);
  });

  it("names the filings whose day isn't typed, and none that has one or isn't made", () => {
    expect(filedWithoutDay({ caseNumber: PERM_NUMBER, i140ReceiptNumber: RECEIPT })).toEqual(["ETA 9089", "I-140"]);
    expect(filedWithoutDay({ caseNumber: PERM_NUMBER, eta9089FilingDate: "2026-05-04" })).toEqual([]);
    expect(filedWithoutDay({ caseNumber: WAGE_NUMBER })).toEqual([]);
  });

  it("reads a work permit receipt as an I-485, except an asylum applicant's", () => {
    expect(i485Filed({ eadReceiptNumber: RECEIPT })).toBe(true);
    expect(i485Filed({ caseBasis: "asylum", eadReceiptNumber: RECEIPT })).toBe(false);
    expect(i485Filed({ caseBasis: "asylum", eadReceiptNumber: RECEIPT, i485ReceiptNumber: RECEIPT })).toBe(true);
    // The same for a travel document.
    expect(i485Filed({ apReceiptNumber: RECEIPT })).toBe(true);
    expect(i485Filed({ caseBasis: "asylum", apReceiptNumber: RECEIPT })).toBe(false);
  });
});

describe("closing a case past its deadline", () => {
  it("closes an unfiled one, and one holding only its wage request's number", () => {
    expect(violation(PAST)?.suggestedAction).toBe("close");
    expect(violation({ ...PAST, caseNumber: WAGE_NUMBER })?.suggestedAction).toBe("close");
  });

  it.each([
    ["the DOL case number", { caseNumber: PERM_NUMBER }],
    ["the ETA 9089's own box", { eta9089CaseNumber: PERM_NUMBER }],
    ["a denial day", { eta9089DenialDate: "2026-12-01" }],
  ])("leaves a filed one alone when the filing is known by %s", (_, held) => {
    expect(violation({ ...PAST, ...held })).toBeNull();
    // With recruitment begun outside the determination, or never dated, the expired wage closed it too.
    expect(violation({ ...PAST, jobOrderStartDate: undefined, sundayAdFirstDate: undefined, noticeOfFilingStartDate: undefined, recruitmentStartDate: undefined, ...held })).toBeNull();
  });

  it.each([
    ["the I-140's receipt number", { i140ReceiptNumber: RECEIPT }],
    ["its receipt day", { i140ReceiptDate: "2026-06-01" }],
    ["its approval", { i140ApprovalDate: "2026-09-01" }],
    ["the I-485 filed on it", { i485ReceiptNumber: RECEIPT }],
  ])("doesn't close a certified case over an I-140 it holds by %s", (_, held) => {
    expect(violation(CERTIFIED)?.type).toBe("eta9089_expired");
    expect(violation({ ...CERTIFIED, ...held })).toBeNull();
  });
});

describe("the central deadline list", () => {
  const WAITING = { ...PAST, pwdDeterminationDate: undefined, sundayAdSecondDate: undefined, filingWindowCloses: "2027-01-20", recruitmentWindowCloses: "2027-01-10" };

  it("keeps the ETA 9089's dates while nothing says it's filed, and drops them all once a number does", () => {
    expect(kinds(PAST)).toContain("filing_window_closes");
    expect(kinds({ ...PAST, caseNumber: WAGE_NUMBER })).toContain("filing_window_closes");
    expect(kinds(WAITING)).toEqual(expect.arrayContaining(["pwd_expiration", "recruitment_window_closes", "second_sunday_ad_deadline"]));
    for (const held of [{ caseNumber: PERM_NUMBER }, { eta9089CaseNumber: PERM_NUMBER }]) {
      expect(kinds({ ...PAST, ...held })).toEqual([]);
      expect(kinds({ ...WAITING, ...held })).toEqual([]);
    }
  });

  it("drops the I-140 deadline once the I-140 is held by its receipt", () => {
    expect(kinds(CERTIFIED)).toEqual(["i140_filing_deadline"]);
    expect(kinds({ ...CERTIFIED, i140ReceiptNumber: RECEIPT })).toEqual([]);
    expect(kinds({ ...CERTIFIED, i140ReceiptDate: "2026-06-01" })).toEqual([]);
  });

  it("keeps the I-140 deadline over an I-485 receipt alone, which may be an earlier petition's", () => {
    expect(kinds({ ...CERTIFIED, i485ReceiptNumber: RECEIPT })).toEqual(["i140_filing_deadline"]);
  });

  it("reminds of a work permit's renewal when the I-485 is held only by a receipt number", () => {
    const cards = { eadExpirationDate: "2027-07-31", apExpirationDate: "2027-03-15" };
    expect(kinds({ ...cards })).toEqual([]);
    for (const held of [{ i485ReceiptNumber: RECEIPT }, { eadReceiptNumber: RECEIPT }]) {
      expect(kinds({ ...cards, ...held }).sort()).toEqual(["ap_expiration", "ead_expiration", "ead_renewal_opens"]);
    }
    expect(kinds({ ...cards, i485ReceiptNumber: RECEIPT, i485DenialDate: "2026-11-01" })).toEqual([]);
    expect(kinds({ ...cards, caseBasis: "asylum", eadReceiptNumber: RECEIPT })).toEqual([]);
  });
});
