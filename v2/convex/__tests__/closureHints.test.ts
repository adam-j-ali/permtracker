/**
 * Auto-close when the wage determination expires is each account's own setting, off unless the person turns it on in
 * Settings (owner, Dec 1 2026). With it off, an open case whose determination has expired is never closed by the app:
 * the case says it can be closed, and the account gets one notice in the app (never an email), with a way to close it
 * or to turn auto-close on.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { getTodayInTimezone } from "../lib/perm/deadlines/timezones";
import { addDays, formatISO } from "../../test-utils/dashboard-fixtures";
import { buildDefaultProfile } from "../lib/userDefaults";
import { MANAGING_ROLE, OWN_CASE_ROLE } from "../lib/audience";
import { CLOSURE_HINT_TITLES, closureHint, mapCaseToEnforcementData } from "../lib/deadlineEnforcementHelpers";

type T = ReturnType<typeof createTestContext>;

const day = (n: number) => formatISO(addDays(new Date(getTodayInTimezone("America/New_York") + "T00:00:00Z"), n));

async function account(t: T, name: string, autoClose: boolean, jobTitle: string = MANAGING_ROLE) {
  const authT = await createAuthenticatedContext(t, name);
  const userId = authT.userId as Id<"users">;
  const email = `${name.toLowerCase().replace(/\s/g, ".")}@example.com`;
  await t.run(async (ctx) => {
    await ctx.db.patch(userId, { email });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email, emailVerified: email });
    await ctx.db.insert("userProfiles", { ...buildDefaultProfile(userId), autoDeadlineEnforcementEnabled: autoClose, jobTitle });
  });
  return { authT, userId };
}

/** A case whose wage determination expired ten days ago with no recruitment begun: one the app would close. */
const expired = (employerName = "Expired Co") => ({
  employerName,
  beneficiaryIdentifier: "E. Person",
  positionTitle: "Engineer",
  pwdExpirationDate: day(-10),
  rfiEntries: [],
  rfeEntries: [],
});

/** The account's unread "can be closed" notices. */
const hintsOf = (t: T, userId: Id<"users">) =>
  t.run(async (ctx) =>
    (
      await ctx.db
        .query("notifications")
        .withIndex("by_user_and_unread", (q) => q.eq("userId", userId).eq("isRead", false))
        .collect()
    ).filter((n) => n.title === CLOSURE_HINT_TITLES.firm),
  );

const emailsQueued = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => /Email|email/.test(j.name)),
  );

async function runHintPass(t: T) {
  await t.mutation(internal.deadlineEnforcement.noteClosableCases, {});
  await finishScheduledFunctions(t);
}

describe("auto-close is off unless the person turns it on", () => {
  setupSchedulerTests();

  it("is off for a new account", async () => {
    const t = createTestContext();
    const userId = await t.run((ctx) => ctx.db.insert("users", { name: "New", email: "new@example.com" }));
    await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    const profile = await t.run((ctx) =>
      ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique(),
    );
    expect(profile?.autoDeadlineEnforcementEnabled).toBe(false);
  });
});

describe("the closure hint", () => {
  setupSchedulerTests();

  it("is offered for an open case whose wage determination expired, only while auto-close is off", () => {
    const c = mapCaseToEnforcementData({ caseStatus: "pwd", pwdExpirationDate: day(-10) });
    expect(closureHint(c, false)?.type).toBe("pwd_expired");
    expect(closureHint(c, true)).toBeNull();
    expect(closureHint(mapCaseToEnforcementData({ caseStatus: "pwd", pwdExpirationDate: day(10) }), false)).toBeNull();
    expect(closureHint(mapCaseToEnforcementData({ caseStatus: "closed", pwdExpirationDate: day(-10) }), false)).toBeNull();
  });

  it("is never offered when recruitment began inside the determination's validity: the filing window governs", () => {
    const c = mapCaseToEnforcementData({
      caseStatus: "recruitment",
      pwdDeterminationDate: day(-100),
      pwdExpirationDate: day(-10),
      jobOrderStartDate: day(-50),
      filingWindowCloses: day(130),
    });
    expect(closureHint(c, false)).toBeNull();
  });

  it("leaves one notice in the app for each such case, no email, and never closes it", async () => {
    const t = createTestContext();
    const { authT, userId } = await account(t, "Hint Person", false);
    const a = await authT.mutation(api.cases.create, expired());
    const fine = await authT.mutation(api.cases.create, { ...expired("Fine Co"), pwdExpirationDate: day(40) });
    await finishScheduledFunctions(t);
    const queuedBefore = (await emailsQueued(t)).length;

    await runHintPass(t);
    const hints = await hintsOf(t, userId);
    expect(hints.map((n) => n.caseId)).toEqual([a]);
    expect(hints[0]!.emailSent).toBe(false);
    expect(hints[0]!.message).toMatch(/PWD expired/);
    expect(hints[0]!.message).toMatch(/turn on auto-close in Settings/);
    expect((await emailsQueued(t)).length).toBe(queuedBefore);
    expect((await t.run((ctx) => ctx.db.get(a)))?.caseStatus).not.toBe("closed");
    expect((await t.run((ctx) => ctx.db.get(fine)))?.caseStatus).not.toBe("closed");

    // Once: a second pass, and a pass after the notice was deleted, raise nothing new.
    await runHintPass(t);
    expect(await hintsOf(t, userId)).toHaveLength(1);
    const told = await hintsOf(t, userId);
    await t.run(async (ctx) => {
      for (const n of told) await ctx.db.delete(n._id);
    });
    await runHintPass(t);
    expect(await hintsOf(t, userId)).toHaveLength(0);
  });

  it("tells someone waiting on their own case in their own words, and names no setting their side doesn't have", async () => {
    const t = createTestContext();
    const { authT, userId } = await account(t, "Waiting Person", false, OWN_CASE_ROLE);
    await authT.mutation(api.cases.create, expired());
    await finishScheduledFunctions(t);
    await runHintPass(t);
    const told = await t.run(async (ctx) => (await ctx.db.query("notifications").withIndex("by_user_and_unread", (q) => q.eq("userId", userId).eq("isRead", false)).collect()).filter((n) => n.title.endsWith(CLOSURE_HINT_TITLES.own)));
    expect(told).toHaveLength(1);
    expect(told[0]!.message).toMatch(/^By the days on your case/);
    expect(told[0]!.message).not.toMatch(/auto-close|PWD|ETA 9089/);
  });

  it("leaves no notice when auto-close is on (the morning run closes the case), nor for the sample case", async () => {
    const t = createTestContext();
    const on = await account(t, "Auto Person", true);
    await on.authT.mutation(api.cases.create, expired());
    const off = await account(t, "Sample Person", false);
    await off.authT.mutation(api.cases.create, { ...expired(), isSample: true });
    await finishScheduledFunctions(t);
    await runHintPass(t);
    expect(await hintsOf(t, on.userId)).toHaveLength(0);
    expect(await hintsOf(t, off.userId)).toHaveLength(0);
  });

  it("is raised by the morning closure run, for the accounts it doesn't close", async () => {
    const t = createTestContext();
    const off = await account(t, "Morning Off", false);
    const offCase = await off.authT.mutation(api.cases.create, expired());
    const on = await account(t, "Morning On", true);
    const onCase = await on.authT.mutation(api.cases.create, expired());
    await finishScheduledFunctions(t);

    await t.action(internal.scheduledJobs.enforceDeadlinesForAllUsers, {});
    await finishScheduledFunctions(t);

    expect((await hintsOf(t, off.userId)).map((n) => n.caseId)).toEqual([offCase]);
    expect((await t.run((ctx) => ctx.db.get(offCase)))?.caseStatus).not.toBe("closed");
    expect((await t.run((ctx) => ctx.db.get(onCase)))?.caseStatus).toBe("closed");
    expect(await hintsOf(t, on.userId)).toHaveLength(0);
  });
});

describe("closing a case from the hint", () => {
  setupSchedulerTests();
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("closes it with the reason the determination gives, and clears its hint", async () => {
    const t = createTestContext();
    const { authT, userId } = await account(t, "Closer", false);
    const id = await authT.mutation(api.cases.create, expired());
    await finishScheduledFunctions(t);
    await runHintPass(t);

    const r = await authT.mutation(api.deadlineEnforcement.closeExpiredCase, { caseId: id });
    expect(r.closureReason).toBe("pwd_expired");
    const c = await t.run((ctx) => ctx.db.get(id));
    expect([c?.caseStatus, c?.closureReason, typeof c?.closedAt]).toEqual(["closed", "pwd_expired", "number"]);
    expect(await hintsOf(t, userId)).toHaveLength(0);
  });

  it("clears a hint whose title begins with the case's name", async () => {
    vi.stubEnv("CASE_NAME_IN_TITLES_OPEN", "on");
    const t = createTestContext();
    const { authT, userId } = await account(t, "Namer", false);
    const id = await authT.mutation(api.cases.create, expired());
    await t.run((ctx) => ctx.db.patch(id, { roadName: "Mom's green card" }));
    await finishScheduledFunctions(t);
    await runHintPass(t);
    const hints = () =>
      t.run(async (ctx) => (await ctx.db.query("notifications").collect()).filter((n) => n.userId === userId && !n.isRead && n.title.endsWith("This case can be closed")));
    expect((await hints()).map((n) => n.title)).toEqual(["Mom's green card: This case can be closed"]);
    await authT.mutation(api.deadlineEnforcement.closeExpiredCase, { caseId: id });
    expect(await hints()).toHaveLength(0);
  });

  it("refuses a case the determination doesn't end, and another account's case", async () => {
    const t = createTestContext();
    const { authT } = await account(t, "Owner", false);
    const fine = await authT.mutation(api.cases.create, { ...expired(), pwdExpirationDate: day(40) });
    const gone = await authT.mutation(api.cases.create, expired("Gone Co"));
    await finishScheduledFunctions(t);
    await expect(authT.mutation(api.deadlineEnforcement.closeExpiredCase, { caseId: fine })).rejects.toThrow(/still lets it go on/);

    const other = await account(t, "Other", false);
    await expect(other.authT.mutation(api.deadlineEnforcement.closeExpiredCase, { caseId: gone })).rejects.toThrow();
    expect((await t.run((ctx) => ctx.db.get(gone)))?.caseStatus).not.toBe("closed");
  });
});
