// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * A new case keeps every detail it was given. `create` takes a field by name and stores fields by name, so one named in
 * the first list alone would be accepted and lost: the person sees "Case created" and their dates are gone. An import
 * file's case is held to the same, and the assistant's in src/lib/ai/__tests__/caseActions.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { CASE_CREATE_FIELDS, importedCase, insertCaseByCreateRules, planCaseCreate } from "../cases";
import schema from "../schema";
import { ASYLUM_COURT_FIELDS } from "../lib/asylumCourt";
import { CASE_OUTCOME_FIELDS } from "../lib/caseOutcomes";
import { ASYLEE_RELATIVE_FIELDS } from "../lib/asyleeRelative";
import { DOL_REVIEW_FIELDS } from "../lib/dolReviewSteps";
import { STEP_DETAIL_FIELDS } from "../lib/stepDetails";
import { VISA_REFUSAL_FIELDS } from "../lib/visaRefusal";
import { PETITION_KIND_FIELDS } from "../lib/petitionKind";
import { CITIZENSHIP_FIELDS } from "../lib/citizenship";
import { COURT_DETAIL_FIELDS } from "../lib/courtHearings";
import { I539_FIELDS } from "../lib/i539";
import { PERSONAL_ONLY_FIELDS } from "../lib/perm/greenCard";
import { PERSONAL_DOC_DATE_FIELDS } from "../lib/personalDocDates";
import { PREMIUM_START_FIELDS } from "../lib/premiumForms";
import { LATER_DECISION_FIELDS } from "../lib/laterDecisions";
import { STEM_REPORT_FIELDS } from "../lib/stemReports";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";

// A notice of intent among the requests, which a code switch holds (lib/laterDecisions.ts).
vi.mock("../lib/laterDecisions", async (original) => ({ ...(await original<object>()), LATER_DECISIONS_OPEN: true }));

const OPEN = ["TPS_ROAD", "DACA_ROAD", "N400_ROAD", "O1_ROAD", "OPT_ROAD", "I751_ROAD", "H4_ROAD", "K1_ROAD", "FIRM_ROADS_OPEN"];

const ROADS: Record<string, { sent: Record<string, unknown>; stage?: string }> = {
  tps: { sent: { caseBasis: "tps", tpsCountry: "LB", i821FilingDate: "2026-06-10", i821BiometricsDate: "2026-07-08" }, stage: "filed" },
  daca: { sent: { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-10-05", dacaExpirationDate: "2027-04-20" }, stage: "filed" },
  asylum: { sent: { caseBasis: "asylum", i589FilingDate: "2026-07-28", asylumOffice: "ZHN" }, stage: "filed" },
  n400: { sent: { caseBasis: "n400", n400FilingDate: "2026-08-03", n400BiometricsDate: "2026-08-28" }, stage: "filed" },
  i751: { sent: { caseBasis: "i751", i751FilingDate: "2026-08-03" }, stage: "filed" },
  opt: { sent: { caseBasis: "opt", optFilingDate: "2026-08-03" }, stage: "filed" },
};

describe("a new case keeps what it was given", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] });
    for (const name of OPEN) vi.stubEnv(name, "on");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  for (const [road, { sent, stage }] of Object.entries(ROADS)) {
    it(`${road}: every detail is on the stored case, and its stage follows them`, async () => {
      const t = createTestContext();
      const user = await createAuthenticatedContext(t, "Person");
      const id = (await user.mutation(api.cases.create, sent as never)) as Id<"cases">;
      const stored = await t.run((ctx) => ctx.db.get(id));
      expect(stored).toMatchObject(sent);
      if (stage) expect(stored?.progressStatus).toBe(stage);
    });
  }

  it("names every personal field in the arguments it takes", () => {
    expect(PERSONAL_ONLY_FIELDS.filter((f) => !CASE_CREATE_FIELDS.includes(f))).toEqual([]);
  });
});

/** What an argument's validator says of itself, as far as making a value for it goes. */
type Shape = { kind: string; value?: unknown; fields?: Record<string, Shape>; element?: Shape; members?: Shape[] };

/** Fields whose text is read, not only kept: a made-up word would be refused, so each has a value that means something. */
const WRITTEN: Record<string, unknown> = {
  additionalRecruitmentStartDate: "2026-03-02",
  additionalRecruitmentEndDate: "2026-03-20",
  jobOrderStartDate: "2026-03-02",
  jobOrderEndDate: "2026-04-06",
  noticeOfFilingStartDate: "2026-03-02",
  noticeOfFilingEndDate: "2026-03-20",
  sundayAdFirstDate: "2026-03-08",
  sundayAdSecondDate: "2026-03-15",
  pwdDeterminationDate: "2026-02-02",
  pwdExpirationDate: "2026-06-30",
  eta9089CertificationDate: "2026-07-01",
  eta9089ExpirationDate: "2026-12-27",
  socCode: "15-1252",
};

/** One value for a field, with every optional part of it filled in. */
function sample(shape: Shape, field: string): unknown {
  if (field in WRITTEN) return WRITTEN[field];
  switch (shape.kind) {
    case "string":
      return /date$|due|received|submitted/i.test(field) ? "2026-05-04" : `kept ${field}`;
    case "float64":
      return 7;
    case "boolean":
      return true;
    case "literal":
      return shape.value;
    case "union":
      return sample(shape.members![0]!, field);
    case "array":
      return [sample(shape.element!, field)];
    case "object":
      return Object.fromEntries(Object.entries(shape.fields!).map(([k, f]) => [k, sample(f, k)]));
    default:
      throw new Error(`No sample for ${field} (${shape.kind})`);
  }
}

const samplesOf = (fields: Record<string, unknown>, leave: readonly string[]) =>
  Object.fromEntries(Object.entries(fields).filter(([k]) => !leave.includes(k)).map(([k, f]) => [k, sample(f as Shape, k)]));

const lostFrom = (sent: Record<string, unknown>, stored: Record<string, unknown> | null) =>
  Object.keys(sent).filter((k) => JSON.stringify(sorted(stored?.[k])) !== JSON.stringify(sorted(sent[k])));
const sorted = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(sorted)
    : v && typeof v === "object"
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, sorted(x)]))
      : v;

/** What an import keeps only when its own rule takes it (switchedDetailsForImport): a made-up value would be left out. */
const HELD_TO_A_RULE = [
  ...COURT_DETAIL_FIELDS, ...ASYLUM_COURT_FIELDS, ...CASE_OUTCOME_FIELDS, ...VISA_REFUSAL_FIELDS, ...PETITION_KIND_FIELDS, ...ASYLEE_RELATIVE_FIELDS, ...STEP_DETAIL_FIELDS, ...DOL_REVIEW_FIELDS, ...PERSONAL_DOC_DATE_FIELDS, ...CITIZENSHIP_FIELDS, ...PREMIUM_START_FIELDS, ...STEM_REPORT_FIELDS, ...I539_FIELDS, ...LATER_DECISION_FIELDS,
] as string[];

describe("every field a new case accepts is stored", () => {
  it("create: whatever the kind of case", async () => {
    const t = createTestContext();
    const { userId } = await createAuthenticatedContext(t, "Person");
    // An id of another row has no made-up value, and the FEIN is stored encrypted.
    const leave = ["duplicateOf", "jobDescriptionTemplateId", "employerFein"];
    const all = schema.tables.cases.validator.fields as unknown as Record<string, unknown>;
    const sent = samplesOf(Object.fromEntries(CASE_CREATE_FIELDS.map((f) => [f, all[f]])), leave);
    const stored = await t.run(async (ctx) => {
      const id = await insertCaseByCreateRules(ctx, userId, sent as never, planCaseCreate(sent as never), "test");
      return (await ctx.db.get(id)) as Record<string, unknown> | null;
    });
    // The stage follows the dates, and a timeline switch that's on is stored as unset (it follows the case).
    expect(lostFrom(sent, stored).filter((f) => !["caseStatus", "progressStatus", "showOnTimeline"].includes(f))).toEqual([]);
  });

  it("an import file: every part of every field, but the old second job title", async () => {
    for (const name of ["OFFERED_WAGE_OPEN", "I485J_RECEIPTS_OPEN", "WORK_VISA_DETAILS_OPEN", "H2_APPEAL_OPEN", "CW1_CASES_OPEN", "FIRM_ROADS_OPEN", ...OPEN]) vi.stubEnv(name, "on");
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    const sent = samplesOf(importedCase.fields, ["jobTitle", "employerFein", "consularPost", "visaIssuedDate", "usEntryDate", ...HELD_TO_A_RULE]);
    await user.mutation(api.cases.importCases, { cases: [sent] } as never);
    const stored = await t.run(async (ctx) => (await ctx.db.query("cases").first()) as Record<string, unknown> | null);
    vi.unstubAllEnvs();
    // `reason` is the older name of an entry's notes: it's kept under the newer one.
    for (const list of ["rfiEntries", "rfeEntries"]) for (const e of sent[list] as Record<string, unknown>[]) delete e.reason;
    expect(lostFrom(sent, stored).filter((f) => f !== "showOnTimeline")).toEqual([]);
  });

  it("an import file's case of another kind keeps its days, and loses only the detail that can't be kept, by name", async () => {
    for (const name of [...OPEN, "ASYLUM_COURT_CLOCK_OPEN", "PERSONAL_DOC_DATES_OPEN", "CITIZENSHIP_OPEN", "STEM_REPORTS_OPEN", "PREMIUM_FORMS_OPEN", "I539_OPEN"]) vi.stubEnv(name, "on");
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    const base = { employerName: "", beneficiaryIdentifier: "" };
    const asylum = {
      ...base, caseBasis: "asylum", caseStatus: "complete", progressStatus: "filed", i589FilingDate: "2026-07-28", asylumOffice: "ZHN",
      immigrationCourt: "annandale-virginia-was", courtHearings: [{ id: "hearing-1790000000000-abc1234", date: "2027-03-02", kind: "master" }],
    };
    // A STEM report on a TPS case has nowhere to go; the TPS days stay.
    const documents = { ...Object.fromEntries(PERSONAL_DOC_DATE_FIELDS.map((f) => [f, "2028-05-01"])), ...Object.fromEntries(CITIZENSHIP_FIELDS.map((f) => [f, "LB"])) };
    const tps = { ...base, caseBasis: "tps", tpsCountry: "LB", i821FilingDate: "2026-06-10", ...documents, optTrainingPlanDate: "2026-08-01" };
    const res = await user.mutation(api.cases.importCases, { cases: [asylum, tps] } as never);
    const stored = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(stored[1]).toMatchObject(documents);
    expect(stored[0]).toMatchObject({ i589FilingDate: "2026-07-28", asylumOffice: "ZHN", immigrationCourt: "annandale-virginia-was", courtHearings: asylum.courtHearings });
    expect(stored[1]).toMatchObject({ tpsCountry: "LB", i821FilingDate: "2026-06-10" });
    expect(stored[1]).not.toHaveProperty("optTrainingPlanDate");
    expect(res.validationWarnings.flatMap((w) => w.errors.map((e) => e.ruleId))).toContain("V-STEM-01");

    // A closed road refuses the file before anything is written, as the form refuses the case.
    vi.stubEnv("TPS_ROAD", "off");
    await expect(user.mutation(api.cases.importCases, { cases: [asylum, tps] } as never)).rejects.toThrow(/Temporary Protected Status/);
    expect(await t.run(async (ctx) => (await ctx.db.query("cases").collect()).length)).toBe(2);
    vi.unstubAllEnvs();
  });

  it("an import file's wage determination without its end gets the day a new case's would", async () => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    const dates = { pwdFilingDate: "2025-09-02", pwdDeterminationDate: "2026-02-02" };
    const id = (await user.mutation(api.cases.create, dates)) as Id<"cases">;
    await user.mutation(api.cases.importCases, { cases: [{ employerName: "Example Co", beneficiaryIdentifier: "A. B.", ...dates }] });
    const [made, imported] = await t.run((ctx) => ctx.db.query("cases").collect());
    expect(made!._id).toBe(id);
    expect(made!.pwdExpirationDate).toBeTruthy();
    expect(imported!.pwdExpirationDate).toBe(made!.pwdExpirationDate);
  });
});
