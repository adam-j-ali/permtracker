/**
 * The cases counted in the public figures (convex/caseFigures.ts, through GET /reported-export): only accounts that
 * switched it on in Settings, only their real cases (no sample, deleted or duplicate case), and only dates and the
 * I-140's kind, never a name, employer, job, case number or note.
 *
 * @module
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContext } from "../../test-utils/convex";
import { buildDefaultProfile } from "../lib/userDefaults";
import { LATER_DATES_COUNTED, LATER_DATES_VERSION, countsLaterDates, laterDates } from "../lib/countedCaseDates";

const SECRET = "test-watched-secret-0123456789";

/** The minimal valid case (the cases table's whole shape), with the dates a test sets. */
let cases = 0;
const caseRow = (userId: Id<"users">, over: Record<string, unknown> = {}) => ({
  userId,
  employerName: "ACME Robotics",
  positionTitle: "Engineer",
  // Its own number each time: two copies of one number count as one case.
  caseNumber: `G-100-26100-${String(++cases).padStart(6, "0")}`,
  caseStatus: "i140" as const,
  progressStatus: "working" as const,
  rfiEntries: [],
  rfeEntries: [],
  notes: [],
  isProfessionalOccupation: false,
  isFavorite: false,
  priorityLevel: "normal" as const,
  tags: [],
  calendarSyncEnabled: true,
  documents: [],
  recruitmentApplicantsCount: 0,
  additionalRecruitmentMethods: [],
  createdAt: 1,
  updatedAt: 1795118400000,
  pwdFilingDate: "2025-01-10",
  pwdDeterminationDate: "2025-07-01",
  eta9089FilingDate: "2025-10-01",
  eta9089CertificationDate: "2026-06-15",
  i140FilingDate: "2026-07-01",
  i140Category: "EB-3" as const,
  i140PremiumProcessing: true,
  ...over,
});

describe("cases counted in the public figures", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("hands over an opted-in account's real cases, dates only, and nothing from anyone else", async () => {
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    const [inId, outId] = await t.run(async (ctx) => {
      const a = await ctx.db.insert("users", { email: "in@example.com" });
      const b = await ctx.db.insert("users", { email: "out@example.com" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(a), countCaseDates: true, countCaseDatesAt: 1 });
      await ctx.db.insert("userProfiles", buildDefaultProfile(b));
      const real = await ctx.db.insert("cases", caseRow(a, { notes: [], petitionKind: "eb4-juvenile", citizenshipCountry: "IR", premiumStartDate: "2026-11-23", offeredWageAmount: 987654, asylumJudgeDecisionDate: "2026-11-24", asylumRemandDate: "2026-11-25", jobOrderStartDate: "2025-08-04", jobOrderEndDate: "2025-09-05", sundayAdFirstDate: "2025-08-10", sundayAdSecondDate: "2025-08-17", noticeOfFilingStartDate: "2025-08-05", noticeOfFilingEndDate: "2025-08-19", additionalRecruitmentMethods: [{ method: "job_fair", date: "2025-08-21" }], courtHearings: [{ id: "hearing-1-a", date: "2026-11-26", kind: "master", adjournment: "8A-venue" }] }));
      await ctx.db.insert("cases", caseRow(a, { isSample: true }));
      await ctx.db.insert("cases", caseRow(a, { deletedAt: 5 }));
      await ctx.db.insert("cases", caseRow(a, { duplicateOf: real }));
      await ctx.db.insert("cases", caseRow(b));
      return [a, b];
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const body = (await res.json()) as { cases: Record<string, unknown>[] };
    expect(body.cases).toHaveLength(1);
    expect(body.cases[0]).toMatchObject({ pwdFilingDate: "2025-01-10", eta9089CertificationDate: "2026-06-15", i140Category: "EB-3", i140PremiumProcessing: true });
    const text = JSON.stringify(body.cases);
    for (const never of ["ACME Robotics", "Engineer", "G-100-26100-111111", "in@example.com", String(inId), String(outId), "employerName", "positionTitle", "caseNumber", "userId", "petitionKind", "juvenile", "citizenshipCountry", '"IR"', "premiumStartDate", "2026-11-23", "offeredWageAmount", "987654", "2026-11-24", "2026-11-25", "2026-11-26", "8A-venue", "2025-08", "2025-09-05", "jobOrder", "sundayAd", "noticeOfFiling", "additionalRecruitment", "job_fair"]) {
      expect(text).not.toContain(never);
    }
  });

  it("leaves out a date an account reading filled, and keeps the same date when the person entered it", async () => {
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    await t.run(async (ctx) => {
      const a = await ctx.db.insert("users", { email: "read@example.com", policyAcceptedVersion: LATER_DATES_VERSION });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(a), countCaseDates: true, countCaseDatesAt: 1 });
      const read = await ctx.db.insert("cases", caseRow(a, { i485FilingDate: "2026-08-01", i485ReceiptDate: "2026-08-05" }));
      const typed = await ctx.db.insert("cases", caseRow(a, { i485FilingDate: "2026-08-02", i485ReceiptDate: "2026-08-06" }));
      const base = { userId: a, form: "I-485", updates: [], firstReadAt: 1, readAt: 1 };
      await ctx.db.insert("uscisAccountReads", { ...base, receipt: "IOE0000000011", receivedOn: "2026-08-05", caseId: read, filled: ["i485ReceiptNumber", "i485ReceiptDate"] });
      await ctx.db.insert("uscisAccountReads", { ...base, receipt: "IOE0000000012", receivedOn: "2026-08-06", caseId: typed });
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const { cases } = (await res.json()) as { cases: Record<string, unknown>[] };
    expect(cases).toHaveLength(2);
    const by = new Map(cases.map((c) => [c.i485FilingDate, c]));
    expect(by.get("2026-08-01")).not.toHaveProperty("i485ReceiptDate");
    expect(by.get("2026-08-02")).toMatchObject({ i485ReceiptDate: "2026-08-06" });
  });

  it("never hands over a family-based case: these rows feed employment figures", async () => {
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    await t.run(async (ctx) => {
      const a = await ctx.db.insert("users", { email: "fam@example.com" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(a), countCaseDates: true, countCaseDatesAt: 1 });
      await ctx.db.insert("cases", caseRow(a));
      await ctx.db.insert(
        "cases",
        caseRow(a, {
          caseBasis: "family",
          familyCategory: "F2A",
          caseStatus: "i485",
          pwdFilingDate: undefined,
          pwdDeterminationDate: undefined,
          eta9089FilingDate: undefined,
          eta9089CertificationDate: undefined,
          i140FilingDate: undefined,
          i140Category: undefined,
          i140PremiumProcessing: undefined,
          i130FilingDate: "2024-03-01",
          i485FilingDate: "2025-01-02",
        }),
      );
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const body = (await res.json()) as { cases: Record<string, unknown>[] };
    expect(body.cases).toHaveLength(1);
    expect(body.cases[0]).toMatchObject({ i140Category: "EB-3" });
  });

  it("hands over a case with no PERM in no PERM figure, and in the I-140's by its own category, NIW apart", async () => {
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    await t.run(async (ctx) => {
      const a = await ctx.db.insert("users", { email: "niw@example.com" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(a), countCaseDates: true, countCaseDatesAt: 1 });
      // A case that changed to a national interest waiver, keeping the PERM dates it had.
      await ctx.db.insert("cases", caseRow(a, { ebCategory: "EB-2-NIW", i140Category: "EB-2-NIW", updatedAt: 1795118400001 }));
      await ctx.db.insert("cases", caseRow(a, { ebCategory: "EB-1A", i140Category: "EB-1", pwdFilingDate: undefined, updatedAt: 1795118400002 }));
      // An investor's petition is the I-526, never an I-140: none of its dates count in an I-140 figure either.
      await ctx.db.insert("cases", caseRow(a, { ebCategory: "EB-5", i140Category: undefined, updatedAt: 1795118400003 }));
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const rows = ((await res.json()) as { cases: Record<string, unknown>[] }).cases;
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      for (const perm of ["pwdFilingDate", "pwdDeterminationDate", "eta9089FilingDate", "eta9089CertificationDate"]) {
        expect(row[perm], perm).toBeUndefined();
      }
    }
    const byCategory = (c: string | undefined) => rows.find((r) => r.i140Category === c);
    expect(byCategory("EB-2-NIW")).toMatchObject({ i140FilingDate: "2026-07-01" });
    expect(byCategory("EB-1A")).toMatchObject({ i140FilingDate: "2026-07-01" });
    expect(byCategory(undefined)?.i140FilingDate).toBeUndefined();
  });

  it("is off until the account switches it on, and the switch turns it off again", async () => {
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    const userId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("users", { email: "me@example.com" });
      await ctx.db.insert("userProfiles", buildDefaultProfile(id));
      await ctx.db.insert("cases", caseRow(id));
      return id;
    });
    const me = t.withIdentity({ subject: userId, email: "me@example.com" });
    const count = async () =>
      ((await (await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } })).json()) as { cases: unknown[] }).cases.length;
    expect(await count()).toBe(0);
    await me.mutation(api.users.setCountCaseDates, { on: true });
    expect(await count()).toBe(1);
    await me.mutation(api.users.setCountCaseDates, { on: false });
    expect(await count()).toBe(0);
  });
});

describe("the steps after the I-140", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("count only with the switch on and the version naming them accepted", () => {
    expect(countsLaterDates(LATER_DATES_VERSION, true)).toBe(true);
    expect(countsLaterDates("2099-01-01", true)).toBe(true);
    expect(countsLaterDates(undefined, true)).toBe(false);
    expect(countsLaterDates("2026-11-29", true)).toBe(false);
    expect(countsLaterDates(LATER_DATES_VERSION, false)).toBe(false);
  });

  it("hand over only the dates a case has, by the table's own names", () => {
    expect(laterDates({ i485ReceiptDate: "2026-09-02", eadApprovalDate: "", cardReceivedDate: "2027-03-01" })).toEqual({
      i485ReceiptDate: "2026-09-02",
      cardReceivedDate: "2027-03-01",
    });
  });

  it("stay out of the export while the policy doesn't name them, even for an account that accepted the newest version", async () => {
    if (LATER_DATES_COUNTED) return;
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    await t.run(async (ctx) => {
      const a = await ctx.db.insert("users", { email: "in@example.com", policyAcceptedVersion: "2099-01-01" });
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(a), countCaseDates: true, countCaseDatesAt: 1 });
      await ctx.db.insert("cases", caseRow(a, { i485ReceiptDate: "2026-09-02", eadApprovalDate: "2026-12-01" }));
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const body = (await res.json()) as { cases: Record<string, unknown>[] };
    expect(body.cases).toHaveLength(1);
    expect(body.cases[0]).not.toHaveProperty("i485ReceiptDate");
    expect(body.cases[0]).not.toHaveProperty("eadApprovalDate");
  });
});

describe("the steps after the I-140, with the switch on", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("come through for an account that accepted the version naming them, and never for one that hasn't", async () => {
    if (!LATER_DATES_COUNTED) return;
    vi.stubEnv("WATCHED_CASES_SECRET", SECRET);
    const t = createTestContext();
    await t.run(async (ctx) => {
      for (const [email, version] of [["yes@example.com", LATER_DATES_VERSION], ["no@example.com", "2026-11-29"]] as const) {
        const u = await ctx.db.insert("users", { email, policyAcceptedVersion: version });
        await ctx.db.insert("userProfiles", { ...buildDefaultProfile(u), countCaseDates: true, countCaseDatesAt: 1 });
        await ctx.db.insert("cases", caseRow(u, { i485ReceiptDate: "2026-09-02", cardReceivedDate: "2027-03-01" }));
      }
    });
    const res = await t.fetch("/reported-export", { headers: { "x-watched-secret": SECRET } });
    const body = (await res.json()) as { cases: Record<string, unknown>[] };
    expect(body.cases).toHaveLength(2);
    expect(body.cases.filter((c) => c.i485ReceiptDate === "2026-09-02" && c.cardReceivedDate === "2027-03-01")).toHaveLength(1);
    expect(body.cases.every((c) => c.pwdFilingDate === "2025-01-10")).toBe(true);
  });
});

