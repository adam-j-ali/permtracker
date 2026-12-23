/**
 * The recruitment stage's time-based progress kept true in the stored case (convex/progressRecompute.ts): a case saved
 * as "Filed" before Dec 1 2026 reads "Waiting period" while its 30 days run, and moves on to the ETA 9089 stage the day
 * they end, without anyone saving it. A status set by hand, a deleted case and every other stage are left alone.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile } from "../lib/userDefaults";

type T = ReturnType<typeof createTestContext>;

/** Recruitment done on Mar 17 2026 (its last step), so the ETA 9089 can be filed from Apr 16. */
const RECRUITED = {
  employerName: "Waiting Co",
  beneficiaryIdentifier: "W. Person",
  positionTitle: "Engineer",
  rfiEntries: [],
  rfeEntries: [],
  pwdFilingDate: "2025-12-01",
  pwdDeterminationDate: "2026-01-10",
  jobOrderStartDate: "2026-02-15",
  jobOrderEndDate: "2026-03-17",
  sundayAdFirstDate: "2026-02-15",
  sundayAdSecondDate: "2026-02-22",
  noticeOfFilingStartDate: "2026-02-17",
  noticeOfFilingEndDate: "2026-03-03",
};

/** Noon Eastern on a day, so the Eastern day is the one named. */
const at = (day: string) => new Date(`${day}T17:00:00Z`);

async function seed(t: T, over: Record<string, unknown> = {}) {
  const authT = await createAuthenticatedContext(t, "Waiting Owner");
  const userId = authT.userId as Id<"users">;
  await t.run(async (ctx) => {
    await ctx.db.insert("userProfiles", buildDefaultProfile(userId));
  });
  const caseId = (await authT.mutation(api.cases.create, { ...RECRUITED, ...over })) as Id<"cases">;
  await finishScheduledFunctions(t);
  return { caseId, read: () => t.run(async (ctx) => (await ctx.db.get(caseId))!) };
}

/** How every case stored before Dec 1 2026 read after recruitment. */
const storeAsOldFiled = (t: T, caseId: Id<"cases">, extra: Record<string, unknown> = {}) =>
  t.run(async (ctx) => ctx.db.patch(caseId, { caseStatus: "recruitment", progressStatus: "filed", ...extra }));

const run = (t: T, dryRun = false) => t.mutation(internal.progressRecompute.recomputePage, { dryRun });

describe("the recruitment stage's time-based progress", () => {
  setupSchedulerTests();
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at("2026-04-01"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("a case saved as 'Filed' in its waiting period reads 'Waiting period' (the dry run counts and writes nothing)", async () => {
    const t = createTestContext();
    const { caseId, read } = await seed(t);
    await storeAsOldFiled(t, caseId);

    expect((await run(t, true)).changed).toBe(1);
    expect((await read()).progressStatus).toBe("filed");

    expect((await run(t)).changed).toBe(1);
    const c = await read();
    expect([c.caseStatus, c.progressStatus]).toEqual(["recruitment", "waiting_period"]);
    // Nobody edited the case: its edit time stands.
    expect((await run(t)).changed).toBe(0);
  });

  it("moves on to the ETA 9089 stage on the day the 30 days end, without a save", async () => {
    const t = createTestContext();
    const { caseId, read } = await seed(t);
    await storeAsOldFiled(t, caseId, { progressStatus: "waiting_period" });
    vi.setSystemTime(at("2026-04-15"));
    expect((await run(t)).changed).toBe(0);
    vi.setSystemTime(at("2026-04-16"));
    expect((await run(t)).changed).toBe(1);
    const c = await read();
    expect([c.caseStatus, c.progressStatus]).toEqual(["eta9089", "working"]);
  });

  it("leaves a status set by hand, a deleted case and every other stage alone", async () => {
    const t = createTestContext();
    const byHand = await seed(t);
    await storeAsOldFiled(t, byHand.caseId, { progressStatusOverride: true });
    const deleted = await seed(t, { employerName: "Gone Co" });
    await storeAsOldFiled(t, deleted.caseId, { deletedAt: Date.now() });
    const early = await seed(t, { employerName: "Early Co", jobOrderStartDate: undefined, jobOrderEndDate: undefined });
    const before = (await early.read()).progressStatus;

    expect((await run(t)).changed).toBe(0);
    expect((await byHand.read()).progressStatus).toBe("filed");
    expect((await deleted.read()).progressStatus).toBe("filed");
    expect((await early.read()).progressStatus).toBe(before);
  });

  it("the whole pass adds up its pages", async () => {
    const t = createTestContext();
    const { caseId } = await seed(t);
    await storeAsOldFiled(t, caseId);
    const out = await t.action(internal.progressRecompute.recomputeAll, { dryRun: true });
    expect(out).toMatchObject({ dryRun: true, changed: 1 });
    expect(out.pages).toBeGreaterThan(0);
  });
});

describe("the numbers pass", () => {
  setupSchedulerTests();

  it("moves a wage request stored as a filed PERM back, and leaves a stage set by hand", async () => {
    const t = createTestContext();
    const number = "P-100-26152-966538";
    const bare = { pwdDeterminationDate: undefined, jobOrderStartDate: undefined, jobOrderEndDate: undefined, sundayAdFirstDate: undefined, sundayAdSecondDate: undefined, noticeOfFilingStartDate: undefined, noticeOfFilingEndDate: undefined, pwdCaseNumber: number };
    const wrong = await seed(t, bare);
    const byHand = await seed(t, bare);
    await t.run(async (ctx) => {
      await ctx.db.patch(wrong.caseId, { caseNumber: number, caseStatus: "eta9089", progressStatus: "filed" });
      await ctx.db.patch(byHand.caseId, { caseNumber: number, caseStatus: "eta9089", progressStatus: "filed", progressStatusOverride: true });
    });

    expect((await t.mutation(internal.progressRecompute.recomputePage, { scope: "numbers" })).changed).toBe(1);
    expect((await wrong.read()).caseStatus).toBe("pwd");
    expect((await wrong.read()).progressStatus).toBe("filed");
    expect((await byHand.read()).caseStatus).toBe("eta9089");
  });
});
