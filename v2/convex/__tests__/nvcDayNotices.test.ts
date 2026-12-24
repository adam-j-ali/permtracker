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
import { isNvcDayType, nvcReadingsOf } from "../lib/nvcDayNotice";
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
    await ctx.db.patch(me.userId, { email: "owner@example.com" });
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

describe("the stored weekly readings", () => {
  it("are read newest first, a broken one left out", () => {
    expect(nvcReadingsOf(JSON.stringify({ readings: [READINGS[1], { asOf: "soon" }, null, READINGS[0]] })).map((r) => r.asOf)).toEqual([ago(3), ago(17)]);
    expect(nvcReadingsOf(null)).toEqual([]);
    expect(nvcReadingsOf("null")).toEqual([]);
  });
});
