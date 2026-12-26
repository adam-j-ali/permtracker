/**
 * The notice that the National Visa Center has reached a saved case's day: nothing while the switch is off, one in the
 * app and one email row, once a step a case whatever happens to the notification after, and none to an account that
 * turned it off, is locked, or stopped waiting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { addDaysToISO } from "../lib/dateValidation";
import { isNvcDayType, nvcReadingsOf, nvcWeekLine } from "../lib/nvcDayNotice";
import { NVC_SEASONAL_VERSION } from "../lib/policyConsent";
import { copiesByCase } from "../lib/reminderRecipients";
import { easternDay } from "../lib/time";

const mirror = vi.hoisted(() => ({ json: null as string | null, fails: false }));
vi.mock("../lib/publicMirror", async (original) => ({
  ...(await original<typeof import("../lib/publicMirror")>()),
  one: async () => {
    if (mirror.fails) throw new Error("mirror down");
    return mirror.json === null ? null : { json: mirror.json };
  },
}));
const product = vi.hoisted(() => ({ off: false }));
vi.mock("../lib/productUpdates", () => ({ productUpdatesOff: async () => product.off }));

setupSchedulerTests();
const today = easternDay();
const ago = (n: number) => addDaysToISO(today, -n);
const reading = (asOf: string, reviewedThrough: string) => ({ asOf, createdThrough: ago(10), reviewedThrough, creationLagDays: 7, reviewLagDays: 74 });
// NVC reached documents from 80 days ago in this week's page; two weeks before it was at 90 days ago.
const READINGS = [reading(ago(3), ago(80)), reading(ago(17), ago(90))];

beforeEach(() => {
  vi.stubEnv("NVC_DAY_NOTICE_OPEN", "on");
  mirror.json = JSON.stringify({ readings: READINGS });
  mirror.fails = false;
  product.off = false;
});
afterEach(() => vi.unstubAllEnvs());

type T = ReturnType<typeof createTestContext>;
async function setup(extra: Record<string, unknown> = {}) {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email: "owner@example.com", signupPolicyVersion: NVC_SEASONAL_VERSION });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "owner@example.com", emailVerified: "owner@example.com" });
  });
  await me.mutation(api.users.ensureUserProfile, {});
  const id = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
  await finishScheduledFunctions(t);
  await t.run((ctx) => ctx.db.patch(id, { greenCardPath: "consular", caseStatus: "consular", ds260SubmittedDate: ago(85), ...extra }));
  return { t, me, id };
}
const due = async (t: T) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, { nvc: READINGS })).filter((r) => isNvcDayType(r.deadlineType));
const told = (t: T) => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => isNvcDayType(n.deadlineType)));
/** The NVC rows of every reminder email the run scheduled. */
const emails = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((j) => j.name.includes("sendDeadlineDigestEmail"))
      .flatMap((j) => (j.args[0] as { items: { deadlineType: string }[] }).items.map((i) => i.deadlineType).filter((d) => d.startsWith("NVC "))),
  );
const run = (t: T) => t.action(internal.deadlineDigest.runDeadlineReminders, {});

describe("the notice that NVC has reached a case's day", () => {
  it("is off until its switch is on: nothing due, nothing read, nothing told", async () => {
    vi.stubEnv("NVC_DAY_NOTICE_OPEN", "");
    const { t, me, id } = await setup();
    expect(await me.query(api.nvcDayNotices.isOpen, {})).toBe(false);
    expect(await due(t)).toEqual([]);
    expect(await t.mutation(internal.nvcDayNotices.claim, { caseId: id, step: "documents" })).toBe(false);
    await run(t);
    expect(await told(t)).toEqual([]);
  });

  it("is one notice and one email row, then never again, even once the notice is deleted", async () => {
    const { t, id } = await setup();
    await run(t);
    const [first, ...rest] = await told(t);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ caseId: id, deadlineType: "nvc_reached_documents", priority: "normal" });
    expect(first!.message).toContain("NVC is now reviewing documents from the day the DS-260 went in. Check CEAC");
    expect(await emails(t)).toEqual(["NVC is reviewing documents from this case's day"]);
    await t.run((ctx) => ctx.db.delete(first!._id as Id<"notifications">));
    await run(t);
    expect(await told(t)).toEqual([]);
    expect(await emails(t)).toHaveLength(1);
  });

  it("tells, on its first run, only the case NVC reached in the last two weeks, never the ones it reached before", async () => {
    // Three pages: documents from 95 days ago a month back, from 90 days ago 17 days back, from 80 days ago this week.
    mirror.json = JSON.stringify({ readings: [...READINGS, reading(ago(31), ago(95))] });
    const { t, me, id } = await setup();
    for (const sent of [ago(92), ago(200)]) {
      const other = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer" });
      await finishScheduledFunctions(t);
      await t.run((ctx) => ctx.db.patch(other, { greenCardPath: "consular", caseStatus: "consular", ds260SubmittedDate: sent }));
    }
    await run(t);
    expect((await told(t)).map((n) => n.caseId)).toEqual([id]);
    expect(await emails(t)).toHaveLength(1);
  });

  it("goes to an account from before the text only once it says yes, and so does the summary's count", async () => {
    const { t, me, id } = await setup();
    await t.run((ctx) => ctx.db.patch(me.userId, { signupPolicyVersion: "2026-12-26" }));
    const count = () => t.query(internal.nvcDayNotices.waitingFor, { userId: me.userId });
    await run(t);
    expect(await told(t)).toEqual([]);
    expect(await t.mutation(internal.nvcDayNotices.claim, { caseId: id, step: "documents" })).toBe(false);
    expect(await count()).toEqual({ cases: 0, documents: 0 });
    await me.mutation(api.savedFactUses.answer, { use: "nvcDay", yes: true });
    expect(await count()).toEqual({ cases: 0, documents: 1 });
    await run(t);
    expect(await told(t)).toHaveLength(1);
  });

  it("tells the case's opening and its documents apart, each once", async () => {
    const { t, id } = await setup({ ds260SubmittedDate: undefined, nvcReceivedDate: ago(12) });
    // The page before this week's hadn't reached 12 days ago.
    mirror.json = JSON.stringify({ readings: [READINGS[0], { ...READINGS[1]!, createdThrough: ago(20) }] });
    await run(t);
    expect((await told(t)).map((n) => n.deadlineType)).toEqual(["nvc_reached_case"]);
    await t.run((ctx) => ctx.db.patch(id, { nvcCaseNumber: "ABC2026000001", ds260SubmittedDate: ago(85) }));
    await run(t);
    expect((await told(t)).map((n) => n.deadlineType)).toEqual(["nvc_reached_case", "nvc_reached_documents"]);
  });

  it("isn't due before NVC gets there, long after it did, once the case is complete, or on a closed or locked one", async () => {
    const { t, me, id } = await setup();
    const set = (patch: Record<string, unknown>) => t.run((ctx) => ctx.db.patch(id, patch));
    expect(await due(t)).toHaveLength(1);
    for (const [on, off] of [
      [{ ds260SubmittedDate: ago(79) }, { ds260SubmittedDate: ago(85) }],
      [{ ds260SubmittedDate: ago(90) }, { ds260SubmittedDate: ago(85) }],
      [{ nvcDocumentarilyCompleteDate: ago(1) }, { nvcDocumentarilyCompleteDate: undefined }],
      [{ caseStatus: "closed" }, { caseStatus: "consular" }],
    ]) {
      await set(on!);
      expect(await due(t), JSON.stringify(on)).toEqual([]);
      await set(off!);
    }
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
      await ctx.db.patch(p!._id, { suspendedAt: Date.now(), suspendedReason: "By hand" });
    });
    expect(await due(t)).toEqual([]);
  });

  it("goes to the account alone, never to the second person on the case", async () => {
    const { t } = await setup();
    expect(copiesByCase((await due(t)) as never).size).toBe(0);
  });

  it("keeps to the app with its email switch off, and to nothing with product updates off", async () => {
    const { t, me } = await setup();
    product.off = true;
    await run(t);
    expect(await told(t)).toEqual([]);
    product.off = false;
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
      await ctx.db.patch(p!._id, { emailDeadlineReminderNvc: false });
    });
    await run(t);
    expect(await told(t)).toHaveLength(1);
    expect(await emails(t)).toEqual([]);
  });

  it("isn't lost when State's dates can't be read: the run goes on, and the next one tells it", async () => {
    const { t } = await setup();
    mirror.fails = true;
    await expect(run(t)).resolves.toMatchObject({ processed: 0 });
    expect(await told(t)).toEqual([]);
    mirror.fails = false;
    await run(t);
    expect(await told(t)).toHaveLength(1);
  });
});

describe("a manager's cases waiting on NVC", () => {
  it("lists only the open ones waiting on a step, and Select all takes the same", async () => {
    const { me, id } = await setup();
    await me.mutation(api.cases.create, { employerName: "Beta", positionTitle: "Analyst" });
    const listed = await me.query(api.cases.listFiltered, { atNvc: true, pageSize: 50 });
    expect(listed.cases.map((c) => c._id)).toEqual([id]);
    expect(await me.query(api.cases.listFilteredIds, { atNvc: true })).toEqual([id]);
    expect((await me.query(api.cases.listFiltered, { pageSize: 50 })).cases).toHaveLength(2);
  });

  it("counts them by step for the weekly summary, the sample case left out", async () => {
    const { t, me, id } = await setup();
    expect(await t.query(internal.nvcDayNotices.waitingFor, { userId: me.userId })).toEqual({ cases: 0, documents: 1 });
    await t.run((ctx) => ctx.db.patch(id, { isSample: true }));
    expect(await t.query(internal.nvcDayNotices.waitingFor, { userId: me.userId })).toEqual({ cases: 0, documents: 0 });
  });

  it("goes in a manager's summary once it's on, and in none while it's off", async () => {
    const { t, me } = await setup();
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
      await ctx.db.patch(p!._id, { emailNotificationsEnabled: true, emailWeeklyDigest: true, jobTitle: "Paralegal" });
    });
    const lines = () =>
      t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect())
          .filter((j) => j.name.includes("sendWeeklyDigestEmail"))
          .map((j) => (j.args[0] as { digestContent: { nvc?: string } }).digestContent.nvc ?? null),
      );
    vi.stubEnv("NVC_DAY_NOTICE_OPEN", "");
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    vi.stubEnv("NVC_DAY_NOTICE_OPEN", "on");
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect(await lines()).toEqual([null, expect.stringContaining("1 case is waiting on the National Visa Center")]);
  });

  it("says only the steps they wait on, and nothing when none do", () => {
    const newest = { asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74 };
    expect(nvcWeekLine({ cases: 1, documents: 0 }, newest)).toBe("1 case is waiting on the National Visa Center. On December 21, 2026, it was opening cases it received Dec 14, 2026.");
    expect(nvcWeekLine({ cases: 1, documents: 2 }, newest)).toContain("3 cases are waiting on the National Visa Center. On December 21, 2026, it was opening cases it received Dec 14, 2026 and reviewing documents sent Oct 8, 2026.");
    expect(nvcWeekLine({ cases: 0, documents: 0 }, newest)).toBeNull();
    expect(nvcWeekLine({ cases: 1, documents: 0 }, undefined)).toBeNull();
  });
});

describe("the stored weekly readings", () => {
  it("are read newest first, a broken one left out", () => {
    expect(nvcReadingsOf(JSON.stringify({ readings: [READINGS[1], { asOf: "soon" }, null, READINGS[0]] })).map((r) => r.asOf)).toEqual([ago(3), ago(17)]);
    expect(nvcReadingsOf(null)).toEqual([]);
    expect(nvcReadingsOf("null")).toEqual([]);
  });
});
