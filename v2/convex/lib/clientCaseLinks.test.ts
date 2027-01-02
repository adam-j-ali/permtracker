/**
 * The rules for sharing a case with a client that need no database: the invitation's key and what's stored for it,
 * the link the email carries, who the email says asked, and which of a case's fields the client's account reads.
 */
import { WORK_VISA_TEXT_FIELDS } from "./perm/workVisa";
import { describe, expect, it } from "vitest";

import type { Doc } from "../_generated/dataModel";
import schema from "../schema";
import {
  A_GREEN_CARD_CASE,
  CLIENT_CASE_FIELDS,
  CLIENT_READ_WITHOUT_WORDS,
  SHARED_VIEW_PARTS,
  sharedViewPartsFor,
  clientAcceptUrl,
  clientCaseView,
  clientInviterLabel,
  hashClientLinkKey,
  isClientLinkKey,
  newClientLinkKey,
  sharedCaseLine,
} from "./clientCaseLinks";
import { PERSONAL_ONLY_BASES } from "./perm/greenCard";
import { A_PERM_CASE, SOMEONE } from "./reminderRecipients";

const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

describe("the invitation's key", () => {
  it("is pcl_ and 40 random letters and digits, different every time", () => {
    const keys = new Set(Array.from({ length: 200 }, () => newClientLinkKey(random)));
    expect(keys.size).toBe(200);
    for (const key of keys) {
      expect(key).toMatch(/^pcl_[A-Za-z0-9]{40}$/);
      expect(isClientLinkKey(key)).toBe(true);
    }
  });

  it("skips the bytes that would favour some characters", () => {
    // Every byte 248 or more is dropped; the key still comes out whole.
    let call = 0;
    const key = newClientLinkKey((n) => new Uint8Array(n).fill(call++ === 0 ? 250 : 7));
    expect(key).toBe(`pcl_${"H".repeat(40)}`);
  });

  it("refuses anything else by its shape, the length first", () => {
    for (const text of ["", "pcl_", `pcl_${"a".repeat(39)}`, `pcl_${"a".repeat(41)}`, `pcl-${"a".repeat(40)}`, `pcl_${"a".repeat(39)}-`, "x".repeat(1_000_000)]) {
      expect(isClientLinkKey(text)).toBe(false);
    }
  });

  it("is stored as a purpose-scoped SHA-256 only: never the key, and never the hash any other table would keep", async () => {
    const key = newClientLinkKey(random);
    const hash = await hashClientLinkKey(key);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(key.slice(4));
    const plain = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    expect(hash).not.toBe(plain);
    expect(await hashClientLinkKey(key)).toBe(hash);
  });

  it("rides after the # of the invitation's page, so no server sees it", () => {
    const key = newClientLinkKey(random);
    const url = new URL(clientAcceptUrl(key));
    expect(url.origin).toBe("https://permtracker.app");
    expect(url.pathname).toBe("/cases/shared/accept");
    expect(url.search).toBe("");
    expect(url.hash).toBe(`#${key}`);
    // Sign-in carries a section of up to 64 letters, digits, hyphens and underscores back (src/lib/auth/returnTo.ts).
    expect(url.hash).toMatch(/^#[A-Za-z0-9_-]{1,64}$/);
  });
});

describe("who the invitation says asked", () => {
  it("is the name when it can be shown, else the account's own address, else a PERM Tracker user", () => {
    expect(clientInviterLabel("Jordan Lee", "office@firm.example")).toBe("Jordan Lee");
    expect(clientInviterLabel(SOMEONE, " Office@Firm.example ")).toBe("office@firm.example");
    expect(clientInviterLabel(SOMEONE, undefined)).toBe(SOMEONE);
  });
});

/** Every field the client's account never reads, each kept with the account that keeps the case. */
const KEPT_FROM_CLIENT = [
  // The H-1B and H-2 kinds and fields (lib/perm/workVisa.ts): held from the client until WORK_VISA_CASES_OPEN goes on,
  // when whether a firm's client reads them is decided with their Privacy Policy line.
  ...WORK_VISA_TEXT_FIELDS,
  // The day USCIS denied an H-2 petition (lib/laterDecisions.ts), with the rest of the H-2 fields.
  "h2PetitionDenialDate",
  "h1bRecapturedDays",
  "caseType",
  "userId",
  // Which colleague at the firm has the case (lib/teamCases.ts): the firm's own business.
  "assignedTo",
  "internalCaseNumber",
  "employerFein",
  "beneficiaryIdentifier",
  "socCode",
  "socTitle",
  "jobOrderState",
  "isSample",
  "watchEnabled",
  "dolCertificationDate",
  "pwdWageAmount",
  "pwdWageLevel",
  "pwdRfiReceivedDate",
  "pwdRfiDueDate",
  "pwdRfiSubmittedDate",
  "eta9089AuditDueDate",
  "eta9089AuditResponseDate",
  "sundayAdNewspaper",
  "sundayAdJournalName",
  "recruitmentNotes",
  "recruitmentApplicantsCount",
  "recruitmentSummaryCustom",
  "householdOf",
  "householdRole",
  "derivative",
  "h4StatusOnly",
  "ownRoad",
  "ownVisa",
  "ownCase",
  // Which National Visa Center steps the owner was already told about (nvcDayNotices.ts): the notice's own bookkeeping.
  "nvcDaysTold",
  // Which notices about their own case the owner was already told (caseNotices.ts): the same.
  "noticesTold",
  // Which of the two early document reminders a saved day may have (perm/deadlines/personalDocDeadlines.ts): the same.
  "earlyReminderFor",
  // What USCIS's record said about each receipt and what the person kept against it: their own working notes.
  "receiptChecks",
  // Which premium reminder emails the account that keeps the case was sent: that account's own mail.
  "premiumRemindersSent",
  // Which of its steps the inquiry reminder was sent for: the same.
  "inquiryReminders",
  "countryOfBirth",
  "chargeabilityCountry",
  // The person's country of citizenship (convex/lib/citizenship.ts): its Privacy Policy line names their own case alone.
  "citizenshipCountry",
  // The day premium processing started on a form other than the I-140 (convex/lib/premiumForms.ts): the same.
  "premiumStartDate",
  // The wage the employer offers (convex/lib/offeredWage.ts): the same.
  "offeredWageAmount",
  "i140ServiceCenter",
  "consularPost",
  "immigrationCourt",
  "courtHearings",
  // An asylum case and the two later-step details (Dec 9 2026): their Privacy Policy lines name the person's own use.
  "i589FilingDate",
  "i589ReceiptNumber",
  "asylumOffice",
  "asylumInterviewDate",
  "asylumDecisionDate",
  // The same case in court (convex/lib/asylumCourt.ts): its line names the person's own use alone.
  "asylumJudgeDecisionDate",
  "asylumRemandDate",
  // How the case was decided and its Notice to Appear (convex/lib/caseOutcomes.ts), the same.
  "asylumOfficeOutcome",
  "noticeToAppearDate",
  "judgeOutcome",
  // A visa refused at the consulate (convex/lib/visaRefusal.ts), the same.
  "visaRefusalDate",
  "visaRefusalGround",
  // Which kind of petition it is (convex/lib/petitionKind.ts), the same.
  "petitionKind",
  // A wage review and supervised recruitment (convex/lib/dolReviewSteps.ts), the same.
  "pwdRedeterminationAskedDate",
  "pwdRedeterminationAnsweredDate",
  "pwdRedeterminationOutcome",
  "pwdDirectorAskedDate",
  "pwdDirectorAnsweredDate",
  "pwdDirectorOutcome",
  "pwdBalcaAskedDate",
  "pwdBalcaAnsweredDate",
  "pwdBalcaOutcome",
  "supervisedNoticeDate",
  "supervisedAdDueDate",
  "supervisedAdSentDate",
  "supervisedReportAskedDate",
  "supervisedReportDueDate",
  "supervisedReportSentDate",
  // An asylee's I-730 (convex/lib/asyleeRelative.ts), the same.
  "i730ReceiptNumber",
  "i730FilingDate",
  "i730ApprovalDate",
  "i730DenialDate",
  // An asylum case's fingerprints, an I-130's interview and an I-907's receipt (convex/lib/stepDetails.ts), the same.
  "asylumBiometricsDate",
  "i130InterviewDate",
  "i907ReceiptNumber",
  // A TPS case (convex/lib/tps.ts): its Privacy Policy line names the person's own use alone.
  "tpsCountry",
  "i821ReceiptNumber",
  "i821FilingDate",
  "i821BiometricsDate",
  "i821ApprovalDate",
  "i821DenialDate",
  "tpsReregistrationDate",
  // A DACA case (convex/lib/daca.ts): its Privacy Policy line names the person's own use alone.
  "i821dReceiptNumber",
  "dacaRequestType",
  "i821dFilingDate",
  "i821dBiometricsDate",
  "i821dApprovalDate",
  "i821dDenialDate",
  "dacaExpirationDate",
  "dacaRenewalFilingDate",
  // A naturalization case (convex/lib/naturalization.ts): its Privacy Policy line names the person's own use alone.
  "n400ReceiptNumber",
  "n400FilingDate",
  "n400BiometricsDate",
  "n400InterviewDate",
  "n400ApprovalDate",
  "n400DenialDate",
  "n400OathDate",
  "residentSinceDate",
  "naturalizationPath",
  "n400MarriageDate",
  "n400SpouseCitizenDate",
  // The person's own O-1 (convex/lib/o1Road.ts): its Privacy Policy line names the person's own use alone.
  "o1ReceiptNumber",
  "o1FilingDate",
  "o1Premium",
  "o1RfeIssuedDate",
  "o1RfeResponseDate",
  "o1ApprovalDate",
  "o1DenialDate",
  "o1StatusPath",
  "o1VisaIssuedDate",
  "o1ValidFromDate",
  "o1ValidUntilDate",
  "o1ExtensionFilingDate",
  // An F-1 student's OPT (convex/lib/optRoad.ts): its Privacy Policy line names the person's own use alone.
  "optReceiptNumber",
  "optCategory",
  "optFilingDate",
  "optApprovalDate",
  "optDenialDate",
  "optCardReceivedDate",
  "optStartDate",
  "optEndDate",
  "optEmploymentStartDate",
  "optEmploymentEndDate",
  "optUnemploymentDaysBefore",
  "optTrainingPlanDate",
  "optValidation6Date",
  "optValidation12Date",
  "optEvaluation12Date",
  "optValidation18Date",
  "optValidation24Date",
  "optEvaluationFinalDate",
  // An I-751 case (convex/lib/i751Road.ts): its Privacy Policy line names the person's own use alone.
  "i751ReceiptNumber",
  "i751FilingDate",
  "i751BiometricsDate",
  "i751InterviewDate",
  // A case on another form (convex/lib/otherForm.ts), the person's own too.
  "otherForm",
  "otherClass",
  "otherReceiptNumber",
  "otherFilingDate",
  "otherBiometricsDate",
  "otherRfeDate",
  "otherInterviewDate",
  "otherApprovalDate",
  "otherDenialDate",
  "i751ApprovalDate",
  "i751DenialDate",
  // An H-4 spouse's work permit (convex/lib/h4Road.ts): the person's own use alone.
  "h4ReceiptNumber",
  "h4FilingDate",
  "h4ApprovalDate",
  "h4DenialDate",
  "h4CardReceivedDate",
  "h4CardEndDate",
  "h4RenewalFilingDate",
  "h4Basis",
  // A K-1's petition, visa, entry and wedding (convex/lib/k1Road.ts): the person's own use alone.
  "k1ReceiptNumber",
  "k1FilingDate",
  "k1ApprovalDate",
  "k1DenialDate",
  "k1NvcReceivedDate",
  "k1InterviewDate",
  "k1VisaIssuedDate",
  "k1EntryDate",
  "k1MarriageDate",
  "conditionalCardEndDate",
  // The work permit's and the travel document's own fingerprints and arrival days (convex/lib/perm/greenCard.ts
  // PERMIT_DETAIL_DATE_FIELDS): kept for the person's own case page.
  "eadBiometricsDate",
  "eadReceivedDate",
  "apBiometricsDate",
  "apReceivedDate",
  "i485FieldOffice",
  "nvcCaseNumber",
  // The name the person gave their own case (Dec 13 2026): it can hold a family member's name, so it stays theirs.
  "roadName",
  // The days the person's own passport, I-94 and visa stamp end (convex/lib/personalDocDates.ts): their own use alone.
  "passportExpirationDate",
  "i94ExpirationDate",
  "visaStampExpirationDate",
  // The person's own I-539 (convex/lib/i539.ts), theirs alone.
  "i539ReceiptNumber",
  "i539FilingDate",
  "i539BiometricsDate",
  "i539RfeDate",
  "i539RfeDueDate",
  "i539RfeAnsweredDate",
  "i539ApprovalDate",
  "i539DenialDate",
  "priorityLevel",
  "isFavorite",
  "isPinned",
  "notes",
  "tags",
  "jobDescriptionPositionTitle",
  "jobDescription",
  "jobDescriptionTemplateId",
  "calendarEventIds",
  "calendarSyncEnabled",
  "showOnTimeline",
  "documents",
  "duplicateOf",
  "markedAsDuplicateAt",
  "closureHintFor",
  "createdAt",
  "deletedAt",
];
/** Read, with the firm's own words taken out (clientCaseView). */
const READ_WITHOUT_WORDS = CLIENT_READ_WITHOUT_WORDS;

describe("what the client's account reads of a case", () => {
  it("decides every field of the cases table: a new field reaches the client only by being named", () => {
    const fields = Object.keys(schema.tables.cases.validator.fields).sort();
    const decided = [...CLIENT_CASE_FIELDS, ...KEPT_FROM_CLIENT, ...READ_WITHOUT_WORDS];
    expect(new Set(decided).size).toBe(decided.length);
    expect([...decided].sort()).toEqual(fields);
  });

  it("copies the named fields, drops the rest, and takes the firm's words out of requests and recruitment steps", () => {
    const doc = {
      _id: "c1",
      _creationTime: 1,
      userId: "u1",
      employerName: "ACME Robotics",
      positionTitle: "Robotics Engineer",
      beneficiaryIdentifier: "PRIVATE",
      notes: [{ id: "n", content: "PRIVATE", createdAt: 1, status: "pending" }],
      caseStatus: "eta9089",
      progressStatus: "filed",
      isProfessionalOccupation: false,
      eta9089FilingDate: "2026-07-01",
      rfiEntries: [{ id: "r", title: "PRIVATE", notes: "PRIVATE", receivedDate: "2026-08-01", responseDueDate: "2026-08-31", createdAt: 2 }],
      additionalRecruitmentMethods: [{ method: "job_fair", date: "2026-04-01", description: "PRIVATE", subEntries: [{ date: "2026-04-02", description: "PRIVATE" }] }],
      documents: [],
      tags: [],
      updatedAt: 3,
    } as unknown as Doc<"cases">;
    const view = clientCaseView(doc);
    expect(view).toEqual({
      employerName: "ACME Robotics",
      positionTitle: "Robotics Engineer",
      caseStatus: "eta9089",
      progressStatus: "filed",
      isProfessionalOccupation: false,
      eta9089FilingDate: "2026-07-01",
      updatedAt: 3,
      rfiEntries: [{ id: "r", receivedDate: "2026-08-01", responseDueDate: "2026-08-31", createdAt: 2 }],
      rfeEntries: [],
      additionalRecruitmentMethods: [{ method: "job_fair", date: "2026-04-01", subEntries: [{ date: "2026-04-02" }] }],
    });
    expect(JSON.stringify(view)).not.toContain("PRIVATE");
  });

  it("never names a kind of case kept for the person's own use, and keeps every other kind", () => {
    const of = (caseBasis: string) =>
      clientCaseView({ employerName: "", positionTitle: "", caseStatus: "pwd", progressStatus: "working", isProfessionalOccupation: false, updatedAt: 1, caseBasis, additionalRecruitmentMethods: [] } as unknown as Doc<"cases">);
    for (const kind of PERSONAL_ONLY_BASES) expect(of(kind), kind).not.toHaveProperty("caseBasis");
    for (const kind of ["employment", "family"]) expect(of(kind).caseBasis, kind).toBe(kind);
  });
});

describe("what the card sharing a person's own case says they'll see", () => {
  it("names every field the shared view carries in exactly one plain line, and nothing it doesn't carry", () => {
    const named = SHARED_VIEW_PARTS.flatMap((p) => p.fields);
    expect(new Set(named).size).toBe(named.length);
    expect([...named].sort()).toEqual([...CLIENT_CASE_FIELDS, ...CLIENT_READ_WITHOUT_WORDS].sort());
    for (const part of SHARED_VIEW_PARTS) expect(part.says).toMatch(/^[A-Z].*\.$/);
  });

  const lines = (c: Record<string, unknown>) => sharedViewPartsFor(c).map((p) => p.says);
  const FAMILY = { caseBasis: "family", familyCategory: "F2A", employerName: "", positionTitle: "", isProfessionalOccupation: false, rfiEntries: [], rfeEntries: [], additionalRecruitmentMethods: [] };

  it("lists only what a family case has: nothing of DOL's, the recruitment's or the I-140's", () => {
    expect(lines(FAMILY)).toEqual([
      "Where the case stands, and whether the case was closed.",
      "That this is a family-based case, the category, and whether you adjust status in the US or go through consular processing.",
      "The USCIS receipt numbers.",
      "The date of each step, from the I-130 to the card.",
      "The dates of any request USCIS sent, and the day of the answer, never what the request said.",
    ]);
    expect(lines(FAMILY).join(" ")).not.toMatch(/DOL|wage|recruitment|premium|employer/i);
    for (const caseBasis of ["asylum", "tps"]) expect(lines({ ...FAMILY, caseBasis }).join(" "), caseBasis).not.toMatch(/DOL|wage|recruitment|premium|employer|family/i);
  });

  it("only ever lists less: every field it names was named before, and an employment case's lines stay as they were", () => {
    const all = SHARED_VIEW_PARTS.flatMap((p) => p.fields);
    for (const caseBasis of ["family", "asylum", "tps", "employment", undefined]) {
      const parts = sharedViewPartsFor({ ...FAMILY, caseBasis });
      expect(parts.length).toBeLessThanOrEqual(SHARED_VIEW_PARTS.length);
      for (const p of parts) for (const f of p.fields) expect(all).toContain(f);
    }
    expect(lines({ caseBasis: "employment", employerName: "Acme" })).toEqual(SHARED_VIEW_PARTS.map((p) => p.says));
    expect(lines({ employerName: "Acme" })).toEqual(SHARED_VIEW_PARTS.map((p) => p.says));
  });

  it("never under-says: a family case that still holds a field the short line leaves out keeps the whole line", () => {
    const value: Record<string, unknown> = { isProfessionalOccupation: true, i140PremiumProcessing: true, rfiEntries: [{ id: "r" }], additionalRecruitmentMethods: [{ method: "job_fair" }] };
    for (const part of SHARED_VIEW_PARTS) {
      for (const field of part.noDol?.without ?? []) {
        expect(part.fields, field).toContain(field);
        expect(lines({ ...FAMILY, [field]: value[field] ?? "2026-01-02" }), field).toContain(part.says);
      }
    }
    // Every field the case holds is behind one of the lines shown, whatever it holds.
    for (const field of [...CLIENT_CASE_FIELDS, ...CLIENT_READ_WITHOUT_WORDS]) {
      const c = { ...FAMILY, [field]: field === "caseBasis" ? "family" : value[field] ?? "2026-01-02" };
      expect(sharedViewPartsFor(c).flatMap((p) => p.fields), field).toContain(field);
    }
  });

  it("names a person's own case it can't name by its job and employer as a green card case", () => {
    expect(sharedCaseLine({ positionTitle: "", employerName: "" }, true)).toBe(A_GREEN_CARD_CASE);
    expect(sharedCaseLine({ positionTitle: "", employerName: "" }, false)).toBe(A_PERM_CASE);
    expect(sharedCaseLine({ positionTitle: "Engineer", employerName: "Acme" }, true)).toBe("Engineer at Acme");
  });
});
