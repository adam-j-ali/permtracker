// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * A person's own export read back through the import gives back the case they had, for every road. The export and the
 * import are two halves in two places (src/lib/export, src/lib/import and convex/cases.ts importCases), so this runs
 * both against a stored case rather than trusting each half's own list of fields.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildFullCasesJSON, type FullCaseData } from "../../src/lib/export/caseExport";
import { parseCaseImportFile } from "../../src/lib/import/caseImport";
import { toImportCaseArgs } from "../../src/lib/import/importArgs";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";

const SWITCHES = [
  "TPS_ROAD", "DACA_ROAD", "N400_ROAD", "O1_ROAD", "OPT_ROAD", "I751_ROAD", "H4_ROAD", "K1_ROAD", "OTHER_ROAD", "FIRM_ROADS_OPEN",
  "ASYLUM_COURT_CLOCK_OPEN", "CASE_OUTCOMES_OPEN", "CONSULAR_DETAILS_OPEN",
];

const HEARING = { id: "hearing-1790000000000-abc1234", date: "2026-11-02", kind: "master" as const, adjournment: "17" };

const ROADS: Record<string, Record<string, unknown>> = {
  asylum: {
    caseBasis: "asylum", i589FilingDate: "2026-01-12", i589ReceiptNumber: "ZAR2690000001", asylumOffice: "ZHN",
    asylumInterviewDate: "2026-03-02", asylumDecisionDate: "2026-05-04", asylumOfficeOutcome: "referred",
    noticeToAppearDate: "2026-05-04", immigrationCourt: "annandale-virginia-was", courtHearings: [HEARING],
    asylumJudgeDecisionDate: "2026-11-02", judgeOutcome: "asylum", asylumRemandDate: "2026-12-01",
  },
  tps: { caseBasis: "tps", tpsCountry: "LB", i821ReceiptNumber: "IOE0000000021", i821FilingDate: "2026-06-10", i821BiometricsDate: "2026-07-08" },
  daca: { caseBasis: "daca", dacaRequestType: "renewal", i821dReceiptNumber: "IOE0000000031", i821dFilingDate: "2026-10-05", dacaExpirationDate: "2027-04-20" },
  n400: { caseBasis: "n400", naturalizationPath: "five", n400ReceiptNumber: "IOE0000000041", n400FilingDate: "2026-08-03", n400BiometricsDate: "2026-08-28" },
  o1: { caseBasis: "o1", o1ReceiptNumber: "IOE0000000051", o1FilingDate: "2026-08-03", o1Premium: "yes" },
  opt: { caseBasis: "opt", optCategory: "c3c", optReceiptNumber: "IOE0000000061", optFilingDate: "2026-08-03" },
  i751: { caseBasis: "i751", i751ReceiptNumber: "IOE0000000071", i751FilingDate: "2026-08-03" },
  other: { caseBasis: "other", otherForm: "i129", otherClass: "h1b", otherReceiptNumber: "IOE0000000072", otherFilingDate: "2026-08-03" },
  h4: { caseBasis: "h4", h4Basis: "i140", h4ReceiptNumber: "IOE0000000081", h4FilingDate: "2026-08-03" },
  k1: { caseBasis: "k1", k1ReceiptNumber: "IOE0000000091", k1FilingDate: "2026-08-03" },
  family: { caseBasis: "family", familyCategory: "F2A", i130ReceiptNumber: "IOE0000000092", i130FilingDate: "2024-03-01", i130ReceiptDate: "2024-03-08" },
  h1b: { caseType: "h1b", employerName: "Example Co", lcaFilingDate: "2026-02-02", h1bFilingDate: "2026-04-01", h1bReceiptNumber: "IOE0000000093" },
  perm: {
    employerName: "Example Co", beneficiaryIdentifier: "A. B.", positionTitle: "Engineer", pwdFilingDate: "2025-09-02",
    pwdDeterminationDate: "2025-11-18", jobOrderStartDate: "2026-01-12", jobOrderEndDate: "2026-02-11",
    eta9089FilingDate: "2026-03-20", eta9089CaseNumber: "G-100-26079-000001", greenCardPath: "consular",
    nvcReceivedDate: "2026-10-01", consularPost: "mumbai",
  },
};

/** What the server writes for itself: the row's identity, its stamps and the days it works out. */
const OWN_TO_THE_ROW = new Set([
  "_id", "_creationTime", "userId", "createdAt", "updatedAt", "recruitmentStartDate", "recruitmentEndDate",
  "filingWindowOpens", "filingWindowCloses", "recruitmentWindowCloses",
]);

describe("an export read back through the import is the same case", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] });
    for (const name of SWITCHES) vi.stubEnv(name, "on");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  for (const [road, sent] of Object.entries(ROADS)) {
    it(road, async () => {
      const t = createTestContext();
      const mine = await createAuthenticatedContext(t, "Person");
      const id = (await mine.mutation(api.cases.create, sent as never)) as Id<"cases">;
      const before = (await t.run((ctx) => ctx.db.get(id))) as Record<string, unknown>;

      const file = new File([buildFullCasesJSON([{ ...before, documents: [] } as unknown as FullCaseData])], "perm-cases.json", { type: "application/json" });
      const parsed = await parseCaseImportFile(file);
      const other = await createAuthenticatedContext(t, "Other");
      const result = await other.mutation(api.cases.importCases, {
        cases: parsed.valid.map((c) => toImportCaseArgs(c as Record<string, unknown>)),
      });
      expect(result.validationWarnings).toEqual([]);
      expect(result.importedCount).toBe(1);

      const after = (await t.run(async (ctx) => (await ctx.db.query("cases").collect()).find((c) => c._id !== id))) as Record<string, unknown>;
      // An empty list and no list are the same case.
      const held = (v: unknown) => (Array.isArray(v) && v.length === 0 ? undefined : v);
      const differ = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter((k) => !OWN_TO_THE_ROW.has(k))
        .filter((k) => JSON.stringify(held(after[k])) !== JSON.stringify(held(before[k])));
      expect(Object.fromEntries(differ.map((k) => [k, [before[k], after[k]]]))).toEqual({});
    });
  }
});
