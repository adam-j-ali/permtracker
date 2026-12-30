/**
 * The day's one email of case changes (convex/caseDayEmail.ts): one email for many changes, never two in a day, nothing
 * to an account that's gone or turned these off, a private case never named, and the default by role with the switch on
 * and off.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createAuthenticatedContext, createTestContext, fillRateWindow } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { BUDGETS } from "../lib/alertBudgets";
import { OWN_CASE_ROLE } from "../lib/audience";
import { buildDefaultProfile } from "../lib/userDefaults";

const { SWITCH } = vi.hoisted(() => ({ SWITCH: { on: true } }));
vi.mock("../lib/firmDayEmailSwitch", () => ({
  get FIRM_DAY_EMAIL_ON() {
    return SWITCH.on;
  },
}));

type T = ReturnType<typeof createTestContext>;

const originalFetch = global.fetch;
let SENT: { to: string[]; subject: string; text: string }[] = [];

/** 9:30 PM Eastern on a December day, the run's hour. */
const EVENING = new Date("2026-12-30T21:30:00-05:00");

beforeEach(() => {
  SWITCH.on = true;
  SENT = [];
  vi.useFakeTimers();
  vi.setSystemTime(EVENING);
  vi.stubEnv("AUTH_RESEND_KEY", "re_test_key");
  vi.stubEnv("UNSUBSCRIBE_SECRET", "test-secret");
  vi.stubEnv("CONVEX_SITE_URL", "https://example.convex.site");
  global.fetch = (async (_url: unknown, init?: { body?: string }) => {
    if (init?.body) SENT.push(JSON.parse(init.body) as (typeof SENT)[number]);
    return new Response(JSON.stringify({ id: "sent" }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
});

afterEach(() => {
  global.fetch = originalFetch;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

async function makeFirm(t: T, profile: Record<string, unknown> = {}) {
  const email = `firm-${Math.random().toString(36).slice(2)}@example.com`;
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { name: "Attorney", email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    await ctx.db.insert("userProfiles", {
      ...buildDefaultProfile(userId),
      jobTitle: "Attorney",
      emailStatusUpdates: true,
      emailStatusUpdatesDaily: true,
      ...profile,
    });
    return { userId, email };
  });
}

let caseCount = 0;
async function makeCase(t: T, userId: Id<"users">, over: Record<string, unknown> = {}) {
  caseCount += 1;
  const now = Date.now();
  return await t.run((ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "ACME Robotics",
      positionTitle: "Engineer",
      beneficiaryIdentifier: `Worker ${caseCount}`,
      caseNumber: `G-100-26100-${String(100_000 + caseCount)}`,
      caseStatus: "eta9089",
      progressStatus: "filed",
      liveStatus: "ANALYST REVIEW",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: true,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      createdAt: now,
      updatedAt: now,
      ...over,
    } as never),
  );
}

const move = (t: T, caseId: Id<"cases">, status = "CERTIFIED") =>
  t.mutation(internal.appCaseWatch.recordLiveChange, { caseId, previousStatus: "ANALYST REVIEW", status, isFinal: status !== "RFI ISSUED" });

async function runDay(t: T) {
  const out = await t.action(internal.caseDayEmail.run, {});
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  return out;
}

const waiting = (t: T) =>
  t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.dayEmailWaiting === true));

describe("the day's email of case changes", () => {
  it("sends one email for several changes, says an answer's deadline, and sends nothing again", async () => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId));
    await move(t, await makeCase(t, firm.userId), "RFI ISSUED");
    await move(t, await makeCase(t, firm.userId), "DENIED");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(SENT).toHaveLength(0);

    expect(await runDay(t)).toEqual({ sent: 1 });
    expect(await runDay(t)).toEqual({ sent: 0 });
    expect(SENT).toHaveLength(1);
    expect(SENT[0]!.subject).toBe("3 changes on your cases");
    expect(SENT[0]!.text).toContain("gives the day to answer by, usually 30 days out");
    expect(SENT[0]!.text).toContain("within 30 days of the date on the denial letter");
    expect(await waiting(t)).toHaveLength(0);
  });

  it("never sends a second on one day: a later change waits for tomorrow", async () => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId));
    await runDay(t);
    await move(t, await makeCase(t, firm.userId));
    expect(await runDay(t)).toEqual({ sent: 0 });
    vi.setSystemTime(new Date(EVENING.getTime() + 86_400_000));
    expect(await runDay(t)).toEqual({ sent: 1 });
    expect(SENT).toHaveLength(2);
  });

  it("lists 25 and counts the rest", async () => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    for (let i = 0; i < 27; i++) await move(t, await makeCase(t, firm.userId));
    await runDay(t);
    expect(SENT[0]!.subject).toBe("27 changes on your cases");
    expect(SENT[0]!.text).toContain("And 2 more");
  });

  it("never names an asylum case or one with a court date", async () => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId, { caseBasis: "asylum", beneficiaryIdentifier: "Secret Person", roadName: "Secret Road" }));
    await runDay(t);
    expect(SENT[0]!.text).toContain("A private case");
    expect(SENT[0]!.text).not.toContain("Secret");
    expect(SENT[0]!.text).not.toContain("ACME");
  });

  it.each([
    ["deleted", async (t: T, id: Id<"users">) => t.run((ctx) => ctx.db.patch(id, { deletedAt: Date.now() }))],
    ["with email off", async (t: T, id: Id<"users">) =>
      t.run(async (ctx) => {
        const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", id)).unique();
        await ctx.db.patch(p!._id, { emailStatusUpdates: false });
      })],
  ])("sends nothing to an account %s since the change", async (_name, change) => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId));
    await change(t, firm.userId);
    await runDay(t);
    expect(SENT).toHaveLength(0);
    expect(await waiting(t)).toHaveLength(0);
  });

  it("keeps the changes waiting when the pool is spent", async () => {
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId));
    await fillRateWindow(t, "all", BUDGETS.caseDay.key, 10_000);
    await runDay(t);
    expect(SENT).toHaveLength(0);
    expect(await waiting(t)).toHaveLength(1);
  });

  it("with the switch off, sends each change at once, whatever the account holds", async () => {
    SWITCH.on = false;
    const t = createTestContext();
    const firm = await makeFirm(t);
    await move(t, await makeCase(t, firm.userId));
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(SENT).toHaveLength(1);
    expect(await waiting(t)).toHaveLength(0);
  });
});

describe("the default by first role", () => {
  async function choose(role: string, jobTitle?: string) {
    const t = createTestContext();
    const me = await createAuthenticatedContext(t, "Someone");
    await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(me.userId), ...(jobTitle ? { jobTitle } : {}) }));
    await me.ctx.mutation(api.onboarding.saveOnboardingRole, { role: role as never });
    return await t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", me.userId)).first());
  }

  it.each([
    [true, "Immigration Attorney", true, true],
    [false, "Immigration Attorney", false, undefined],
    [true, OWN_CASE_ROLE, true, undefined],
    [false, OWN_CASE_ROLE, true, undefined],
    [true, "Other", false, undefined],
  ])("switch %s, %s: updates %s, daily %s", async (on, role, updates, daily) => {
    SWITCH.on = on;
    const p = await choose(role);
    expect(p?.emailStatusUpdates).toBe(updates);
    expect(p?.emailStatusUpdatesDaily).toBe(daily);
  });

  it("leaves an account that already had a role as it was", async () => {
    const p = await choose("Immigration Attorney", "Paralegal");
    expect(p?.emailStatusUpdates).toBe(false);
    expect(p?.emailStatusUpdatesDaily).toBeUndefined();
  });
});
