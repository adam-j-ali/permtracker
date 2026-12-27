/**
 * A case's visa status (convex/visaStatus.ts): nothing while the switch is off, only the account that keeps the case,
 * nothing kept that the Privacy Policy's line leaves out, a changed status told once, the weekly reminder, and the
 * extension's reading only after its yes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { addDaysToISO } from "../lib/dateValidation";
import { deleteCaseVisaStatuses, purgeAllUserData } from "../lib/deletion";
import { copiesByCase } from "../lib/reminderRecipients";
import { easternDay } from "../lib/time";
import { VISA_LOOK_REMINDER_TYPE } from "../lib/visaLooks";
import { VISA_READING_CONSENT_VERSION } from "../lib/visaReadingConsent";

setupSchedulerTests();
beforeEach(() => vi.stubEnv("VISA_STATUS_OPEN", "on"));
afterEach(() => vi.unstubAllEnvs());

const NUMBER = "ABC2026000001";
const HASH = "a".repeat(64);
type T = ReturnType<typeof createTestContext>;

async function setup() {
  const t = createTestContext();
  const me = await createAuthenticatedContext(t, "Owner");
  await t.run(async (ctx) => {
    await ctx.db.patch(me.userId, { email: "owner@example.com" });
    await ctx.db.insert("authAccounts", { userId: me.userId, provider: "password", providerAccountId: "owner@example.com", emailVerified: "owner@example.com" });
  });
  const add = async (extra: Record<string, unknown> = {}) => {
    const id = await me.mutation(api.cases.create, { employerName: "Acme", positionTitle: "Engineer", ...extra });
    await finishScheduledFunctions(t);
    return id;
  };
  return { t, me, add };
}
const rows = (t: T) => t.run((ctx) => ctx.db.query("visaStatuses").collect());
const notices = (t: T) => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.title.startsWith("Visa status")));
const setNumber = (t: T, id: Id<"cases">, n = NUMBER) => t.run((ctx) => ctx.db.patch(id, { nvcCaseNumber: n }));

describe("a visa status picked on a case", () => {
  it("is refused and unread while the switch is off", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready" });
    vi.stubEnv("VISA_STATUS_OPEN", "");
    expect(await me.query(api.visaStatus.isOpen, {})).toBe(false);
    expect((await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "refused" })).ok).toBe(false);
    expect(await me.query(api.visaStatus.forCase, { caseId })).toBeNull();
    expect(await me.query(api.visaStatus.mine, {})).toEqual([]);
    // Deleting always works.
    await me.mutation(api.visaStatus.clear, { caseId });
    expect(await rows(t)).toEqual([]);
  });

  it("is read, changed and deleted only by the account that keeps the case", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready", statedOn: easternDay() });
    const other = await createAuthenticatedContext(t, "Other");
    expect(await other.query(api.visaStatus.forCase, { caseId })).toBeNull();
    expect(await other.query(api.visaStatus.mine, {})).toEqual([]);
    expect((await other.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "issued" })).ok).toBe(false);
    await other.mutation(api.visaStatus.clear, { caseId });
    expect(await me.query(api.visaStatus.forCase, { caseId })).toMatchObject({ status: "ready", source: "typed" });
    expect(await me.query(api.visaStatus.mine, {})).toHaveLength(1);
  });

  it("tells a changed status once in the app, and never the first look or a slip put right", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    const today = easternDay();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready", checkedOn: addDaysToISO(today, -3) });
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready", checkedOn: addDaysToISO(today, -2) });
    expect(await notices(t)).toEqual([]);
    expect((await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "refused" })).changed).toBe(true);
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready" });
    const got = await notices(t);
    expect(got.map((n) => n.title)).toEqual(["Visa status is now Refused"]);
  });

  it("goes with its case and with the account", async () => {
    const { t, me, add } = await setup();
    const [a, b] = [await add(), await add()];
    for (const caseId of [a, b]) await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready" });
    await t.run((ctx) => deleteCaseVisaStatuses(ctx, [a]));
    expect((await rows(t)).map((r) => r.caseId)).toEqual([b]);
    await t.run((ctx) => ctx.db.insert("visaReadingConsents", { userId: me.userId, version: "x", consentedAt: 1 }));
    await t.run((ctx) => purgeAllUserData(ctx, me.userId));
    expect(await rows(t)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("visaReadingConsents").collect())).toEqual([]);
  });
});

describe("the case list", () => {
  it("shows each case's status and narrows to one, its select-all included, only while the switch is on", async () => {
    const { me, add } = await setup();
    const [refused, ready] = [await add(), await add()];
    await add();
    await me.mutation(api.visaStatus.save, { caseId: refused, kind: "iv", status: "refused" });
    await me.mutation(api.visaStatus.save, { caseId: ready, kind: "iv", status: "ready" });
    const all = (await me.query(api.cases.listFiltered, {})).cases;
    expect(all).toHaveLength(3);
    expect(all.find((c) => c._id === refused)?.visa).toEqual({ status: "refused", changedOn: easternDay(), checkedOn: easternDay() });
    expect((await me.query(api.cases.listFiltered, { visaStatus: "refused" })).cases.map((c) => c._id)).toEqual([refused]);
    expect(await me.query(api.cases.listFilteredIds, { visaStatus: "refused" })).toEqual([refused]);
    vi.stubEnv("VISA_STATUS_OPEN", "");
    expect((await me.query(api.cases.listFiltered, {})).cases.some((c) => c.visa)).toBe(false);
  });
});

describe("which kind of visa it is", () => {
  it("is needed on the first save, kept after it, and changed when said again", async () => {
    const { me, add } = await setup();
    const caseId = await add();
    expect((await me.mutation(api.visaStatus.save, { caseId, status: "refused" })).ok).toBe(false);
    expect((await me.mutation(api.visaStatus.save, { caseId, kind: "niv", status: "refused" })).ok).toBe(true);
    // "Ready" is an immigrant visa's status alone.
    expect((await me.mutation(api.visaStatus.save, { caseId, status: "ready" })).ok).toBe(false);
    expect((await me.query(api.visaStatus.mine, {}))[0]).toMatchObject({ kind: "niv", status: "refused" });
    expect((await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "ready" })).ok).toBe(true);
    expect(await me.query(api.visaStatus.forCase, { caseId })).toMatchObject({ kind: "iv", status: "ready" });
  });
});

describe("the reminder to look again", () => {
  const due = async (t: T) => (await t.query(internal.scheduledJobs.getCasesNeedingReminders, {})).filter((r) => r.deadlineType === VISA_LOOK_REMINDER_TYPE);

  it("comes a week after the last look, to the account alone, while the status can change and the switch is on", async () => {
    const { t, me, add } = await setup();
    const [open, final, fresh] = [await add(), await add(), await add()];
    const week = addDaysToISO(easternDay(), -7);
    await me.mutation(api.visaStatus.save, { caseId: open, kind: "iv", status: "administrative-processing", checkedOn: week });
    await me.mutation(api.visaStatus.save, { caseId: final, kind: "iv", status: "issued", checkedOn: week });
    await me.mutation(api.visaStatus.save, { caseId: fresh, kind: "iv", status: "ready" });
    const got = await due(t);
    expect(got.map((r) => r.caseId)).toEqual([open]);
    expect(copiesByCase(got as never).size).toBe(0);

    await t.run((ctx) => ctx.db.patch(open, { caseStatus: "closed" }));
    expect(await due(t)).toEqual([]);
    await t.run((ctx) => ctx.db.patch(open, { caseStatus: "i140" }));
    vi.stubEnv("VISA_STATUS_OPEN", "");
    expect(await due(t)).toEqual([]);
  });

  it("skips a locked account", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "refused", checkedOn: addDaysToISO(easternDay(), -7) });
    await me.mutation(api.users.ensureUserProfile, {});
    expect(await due(t)).toHaveLength(1);
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first();
      const lock = { suspendedAt: Date.now(), suspendedReason: "By hand" };
      if (profile) await ctx.db.patch(profile._id, lock);
      else throw new Error("no profile");
    });
    expect(await due(t)).toEqual([]);
  });

  it("isn't sent, by mail or in the app, to an address with product updates off", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "refused", checkedOn: addDaysToISO(easternDay(), -7) });
    vi.stubEnv("AUTH_RESEND_KEY", "test");
    let unsubscribed = true;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ unsubscribed }))));
    const told = () => t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.deadlineType === VISA_LOOK_REMINDER_TYPE).length);
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    expect(await told()).toBe(0);
    unsubscribed = false;
    await t.action(internal.deadlineDigest.runDeadlineReminders, {});
    expect(await told()).toBe(1);
    vi.unstubAllGlobals();
  });

  it("goes once a day", async () => {
    const { t, me, add } = await setup();
    const caseId = await add();
    const today = easternDay();
    await me.mutation(api.visaStatus.save, { caseId, kind: "iv", status: "refused", checkedOn: addDaysToISO(today, -7) });
    await t.run((ctx) =>
      ctx.db.insert("notifications", {
        userId: me.userId, caseId, type: "deadline_reminder", title: "x", message: "x", priority: "normal", isRead: false, emailSent: true,
        deadlineType: VISA_LOOK_REMINDER_TYPE, deadlineDate: today, daysUntilDeadline: 0, createdAt: 1, updatedAt: 1,
      }),
    );
    expect(await due(t)).toEqual([]);
  });
});

describe("the extension's reading", () => {
  async function linked() {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.insert("extensionSessions", { userId: s.me.userId, tokenHash: HASH, extensionId: "x", createdAt: Date.now(), expiresAt: Date.now() + 86_400_000 }));
    const yes = () => s.t.mutation(api.visaStatus.consentFromExtension, { tokenHash: HASH, version: VISA_READING_CONSENT_VERSION });
    const read = (extra: Record<string, unknown> = {}) => s.t.mutation(api.visaStatus.saveFromExtension, { tokenHash: HASH, kind: "iv", status: "ready", ...extra } as never);
    return { ...s, yes, read };
  }

  it("saves nothing before the yes, nor after it's turned off", async () => {
    const { t, add, yes, read } = await linked();
    await setNumber(t, await add());
    expect((await read({ caseNumber: NUMBER })).ok).toBe(false);
    expect((await yes()).ok).toBe(true);
    await t.mutation(api.visaStatus.turnOffFromExtension, { tokenHash: HASH, deleteSaved: false });
    expect((await read({ caseNumber: NUMBER })).ok).toBe(false);
    expect(await rows(t)).toEqual([]);
  });

  it("goes to the one case that holds the number, and never keeps the number", async () => {
    const { t, add, yes, read } = await linked();
    const [a] = [await add(), await add()];
    await setNumber(t, a);
    await yes();
    expect(await read({ caseNumber: "abc 2026000001", statedOn: "2026-01-05", createdOn: "2026-01-02" })).toMatchObject({ ok: true });
    const [row] = await rows(t);
    expect(row).toMatchObject({ caseId: a, source: "extension", statedOn: "2026-01-05", createdOn: "2026-01-02" });
    expect(JSON.stringify(await rows(t))).not.toContain(NUMBER);
  });

  it("asks which case when none holds the number or several do, and saves to the one picked", async () => {
    const { t, add, yes, read } = await linked();
    const [a, b] = [await add(), await add()];
    await yes();
    const none = await read({ caseNumber: NUMBER });
    expect(none.choose).toHaveLength(2);
    expect(await rows(t)).toEqual([]);
    await setNumber(t, a);
    await setNumber(t, b);
    expect((await read({ caseNumber: NUMBER })).choose).toHaveLength(2);
    expect(await rows(t)).toEqual([]);
    expect((await read({ caseId: b })).ok).toBe(true);
    expect((await rows(t)).map((r) => r.caseId)).toEqual([b]);
  });

  it("never saves to a case in another account", async () => {
    const { t, yes, read } = await linked();
    const other = await createAuthenticatedContext(t, "Other");
    const theirs = await other.mutation(api.cases.create, { employerName: "Beta", positionTitle: "Analyst" });
    await finishScheduledFunctions(t);
    await setNumber(t, theirs);
    await yes();
    expect((await read({ caseId: theirs })).ok).toBe(false);
    expect((await read({ caseNumber: NUMBER })).choose).toBeUndefined();
    expect(await rows(t)).toEqual([]);
  });

  it("counts a page it couldn't read a few times a day at most, only after the yes, and keeps no case or words", async () => {
    const { t, yes } = await linked();
    const note = (what: "layout" | "unknown-status") => t.mutation(api.visaStatus.noteFromExtension, { tokenHash: HASH, what });
    const counts = () => t.run(async (ctx) => (await ctx.db.query("authOutcomes").collect()).map(({ day, kind, count }) => ({ day, kind, count })));
    expect((await note("layout")).ok).toBe(false);
    await yes();
    for (const what of ["layout", "unknown-status", "layout", "layout", "layout"] as const) expect((await note(what)).ok).toBe(true);
    const day = easternDay();
    expect(await counts()).toEqual([{ day, kind: "visaLayout", count: 2 }, { day, kind: "visaUnknownStatus", count: 1 }]);
    vi.stubEnv("VISA_STATUS_OPEN", "");
    expect((await note("layout")).ok).toBe(false);
  });

  it("takes back what it read and leaves what the person picked", async () => {
    const { t, me, add, yes, read } = await linked();
    const [a, b] = [await add(), await add()];
    await yes();
    await me.mutation(api.visaStatus.save, { caseId: a, kind: "iv", status: "at-nvc", checkedOn: addDaysToISO(easternDay(), -4) });
    await read({ caseId: a, createdOn: "2026-01-02" });
    await read({ caseId: b });
    await me.mutation(api.visaStatus.turnOffMine, { deleteSaved: true });
    const left = await rows(t);
    expect(left).toHaveLength(1);
    expect(left[0]).toMatchObject({ caseId: a, status: "at-nvc", source: "typed" });
    expect(left[0]!.createdOn).toBeUndefined();
    expect((await me.query(api.visaStatus.readingMine, {}))!.on).toBe(false);
  });
});
