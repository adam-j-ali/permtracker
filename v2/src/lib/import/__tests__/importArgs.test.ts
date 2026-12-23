import { describe, it, expect } from "vitest";
import type { Id } from "@convex/_generated/dataModel";
import { buildFullCasesJSON, type FullCaseData } from "@/lib/export/caseExport";
import { parseCaseImportFile } from "../caseImport";
import { toImportCaseArgs } from "../importArgs";

/**
 * An export read back through the import keeps every field, except the ones
 * the server works out again or that belong to the account it came from.
 */
const SERVER_WORKS_OUT = new Set([
  "_id",
  "recruitmentStartDate",
  "recruitmentEndDate",
  "filingWindowOpens",
  "filingWindowCloses",
  "recruitmentWindowCloses",
  "documents",
  "closureReason",
  "closedAt",
  "createdAt",
  "updatedAt",
]);

const FULL: FullCaseData = {
  _id: "case123" as Id<"cases">,
  _creationTime: 1,
  caseNumber: "C-1",
  internalCaseNumber: "INT-1",
  employerName: "Acme Corp",
  employerFein: "12-3456789",
  beneficiaryIdentifier: "A. B.",
  positionTitle: "Engineer",
  socCode: "15-1252",
  socTitle: "Software Developers",
  jobOrderState: "CA",
  jobDescriptionPositionTitle: "Senior Engineer",
  jobDescription: "Design and build data pipelines.",
  caseStatus: "eta9089",
  progressStatus: "filed",
  progressStatusOverride: true,
  pwdFilingDate: "2025-09-02",
  pwdDeterminationDate: "2025-11-18",
  pwdExpirationDate: "2026-06-30",
  pwdCaseNumber: "P-100-25245-000001",
  pwdWageAmount: 128410,
  pwdWageLevel: "Level III",
  jobOrderStartDate: "2026-01-12",
  jobOrderEndDate: "2026-02-11",
  sundayAdFirstDate: "2026-01-18",
  sundayAdSecondDate: "2026-01-25",
  sundayAdNewspaper: "The Daily",
  sundayAdSecondInJournal: true,
  sundayAdJournalName: "Physics Letters",
  additionalRecruitmentStartDate: "2026-01-15",
  additionalRecruitmentEndDate: "2026-02-10",
  additionalRecruitmentMethods: [{ method: "job_fair", date: "2026-02-01", description: "Campus fair" }],
  recruitmentNotes: "Two applicants, both rejected for lawful reasons.",
  recruitmentApplicantsCount: 2,
  recruitmentSummaryCustom: "Summary text.",
  isProfessionalOccupation: true,
  noticeOfFilingStartDate: "2026-01-12",
  noticeOfFilingEndDate: "2026-01-26",
  eta9089FilingDate: "2026-03-20",
  eta9089AuditDate: "2026-05-01",
  eta9089CertificationDate: "2026-08-01",
  eta9089ExpirationDate: "2027-01-27",
  eta9089CaseNumber: "G-100-26079-000001",
  rfiEntries: [
    { id: "rfi1", title: "RFI", receivedDate: "2026-09-08", responseDueDate: "2026-10-08", createdAt: 5 },
  ],
  rfeEntries: [],
  i140FilingDate: "2026-09-01",
  i140ReceiptDate: "2026-09-03",
  i140ReceiptNumber: "IOE0000000000",
  i140ApprovalDate: undefined,
  i140DenialDate: undefined,
  i140Category: "EB-2",
  i140PremiumProcessing: true,
  i140ServiceCenter: "Nebraska",
  greenCardPath: "adjustment",
  ebCategory: "EB-2",
  countryOfBirth: "IN",
  chargeabilityCountry: "CA",
  i485FilingDate: "2026-10-01",
  i485ReceiptDate: "2026-10-08",
  i485ReceiptNumber: "IOE0000000001",
  i485BiometricsDate: "2026-11-01",
  i485InterviewDate: "2027-03-01",
  i485ApprovalDate: "2027-04-01",
  i485DenialDate: "2027-02-01",
  eadFilingDate: "2026-10-01",
  eadReceiptNumber: "IOE0000000002",
  eadApprovalDate: "2027-01-02",
  apFilingDate: "2026-10-01",
  apReceiptNumber: "IOE0000000003",
  apApprovalDate: "2027-01-03",
  nvcReceivedDate: undefined,
  ds260SubmittedDate: undefined,
  consularInterviewDate: undefined,
  cardProducedDate: "2027-04-05",
  cardReceivedDate: "2027-04-12",
  priorityLevel: "high",
  isFavorite: true,
  isPinned: true,
  notes: [{ id: "n1", content: "Call the employer", createdAt: 7, status: "pending" }],
  tags: ["priority"],
  calendarSyncEnabled: true,
  showOnTimeline: true,
  documents: [],
  createdAt: 1,
  updatedAt: 2,
};

describe("an export read back through the import", () => {
  it("keeps every field the server doesn't work out again", async () => {
    const json = buildFullCasesJSON([FULL]);
    const exported = (JSON.parse(json) as { cases: Record<string, unknown>[] }).cases[0]!;
    const parsed = await parseCaseImportFile(new File([json], "perm-cases.json", { type: "application/json" }));
    expect(parsed.valid).toHaveLength(1);

    const args = toImportCaseArgs(parsed.valid[0] as Record<string, unknown>) as Record<string, unknown>;
    const lost = Object.keys(exported)
      .filter((k) => !SERVER_WORKS_OUT.has(k) && exported[k] !== undefined)
      .filter((k) => JSON.stringify(args[k]) !== JSON.stringify(exported[k]));
    expect(lost).toEqual([]);
  });

  it("reads this app's newest file as its own: a case whose card came stays complete, and a sorted note comes back whole", async () => {
    const note = { id: "n2", content: "Send the forms", createdAt: 8, status: "deleted" as const, priority: "high" as const, category: "client" as const, dueDate: "2026-05-04" };
    const done: FullCaseData = { ...FULL, caseStatus: "complete", progressStatus: "approved", notes: [note] };
    const parsed = await parseCaseImportFile(new File([buildFullCasesJSON([done])], "perm-cases.json", { type: "application/json" }));
    expect(parsed.detectedFormat).toBe("v2");
    expect(toImportCaseArgs(parsed.valid[0] as Record<string, unknown>)).toMatchObject({ caseStatus: "complete", notes: [note] });
  });

  it("keeps an H-1B case an H-1B case, with its dates and numbers", async () => {
    const own = { caseType: "h1b" as const, lcaFilingDate: "2026-02-02", h1bFilingDate: "2026-04-01", h1bEndDate: "2029-09-30", h1bReceiptNumber: "IOE0000000004", h1bRecapturedDays: 12 };
    const parsed = await parseCaseImportFile(new File([buildFullCasesJSON([{ ...FULL, ...own }])], "perm-cases.json", { type: "application/json" }));
    expect(toImportCaseArgs(parsed.valid[0] as Record<string, unknown>)).toMatchObject(own);
  });

  it("keeps a family case's basis, category, I-130 and stage", async () => {
    const family: FullCaseData = {
      ...FULL,
      employerName: "",
      positionTitle: "",
      caseStatus: "i130",
      progressStatus: "filed",
      progressStatusOverride: false,
      caseBasis: "family",
      familyCategory: "F2A",
      i130FilingDate: "2024-03-01",
      i130ReceiptDate: "2024-03-08",
      i130ReceiptNumber: "IOE0000000071",
      i130ApprovalDate: "2025-02-01",
      i130DenialDate: undefined,
    };
    const json = buildFullCasesJSON([family]);
    // v4 brought the family case; every newer version keeps it.
    expect((JSON.parse(json) as { version: string }).version >= "v4").toBe(true);
    const parsed = await parseCaseImportFile(new File([json], "perm-cases.json", { type: "application/json" }));
    expect(parsed.valid).toHaveLength(1);
    const args = toImportCaseArgs(parsed.valid[0] as Record<string, unknown>);
    expect(args).toMatchObject({
      caseBasis: "family",
      familyCategory: "F2A",
      caseStatus: "i130",
      i130FilingDate: "2024-03-01",
      i130ReceiptDate: "2024-03-08",
      i130ReceiptNumber: "IOE0000000071",
      i130ApprovalDate: "2025-02-01",
    });
  });

  it("keeps a consular case's National Visa Center steps, interview letter and 221(g) (v5)", async () => {
    const steps = {
      nvcReceivedDate: "2026-10-01",
      nvcWelcomeLetterDate: "2026-10-03",
      nvcFeesPaidDate: "2026-10-10",
      ds260SubmittedDate: "2026-11-01",
      nvcDocumentarilyCompleteDate: "2027-01-15",
      consularInterviewLetterDate: "2027-04-02",
      consularInterviewDate: "2027-05-06",
      consularAdminProcessingDate: "2027-05-06",
    };
    const consular: FullCaseData = { ...FULL, greenCardPath: "consular", caseStatus: "consular", ...steps };
    const json = buildFullCasesJSON([consular]);
    expect((JSON.parse(json) as { version: string }).version).toBe("v5");
    const parsed = await parseCaseImportFile(new File([json], "perm-cases.json", { type: "application/json" }));
    expect(toImportCaseArgs(parsed.valid[0] as Record<string, unknown>)).toMatchObject(steps);
  });

  it("keeps the work permit's and the travel document's own days, and a request naming its form", async () => {
    const ends = {
      eadBiometricsDate: "2025-08-01",
      eadApprovalDate: "2025-10-01",
      eadReceivedDate: "2025-10-08",
      eadExpirationDate: "2027-09-30",
      apBiometricsDate: "2025-08-02",
      apApprovalDate: "2025-10-01",
      apReceivedDate: "2025-10-09",
      apExpirationDate: "2026-09-30",
      rfeEntries: [{ id: "rfe_1", form: "I-765" as const, receivedDate: "2025-08-20", responseDueDate: "2025-11-12", createdAt: 1 }],
    };
    const adjusting: FullCaseData = { ...FULL, greenCardPath: "adjustment", caseStatus: "i485", i485FilingDate: "2025-07-01", ...ends };
    const json = buildFullCasesJSON([adjusting]);
    const parsed = await parseCaseImportFile(new File([json], "perm-cases.json", { type: "application/json" }));
    expect(toImportCaseArgs(parsed.valid[0] as Record<string, unknown>)).toMatchObject(ends);
  });
});
