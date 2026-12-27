/**
 * Connecting Google Calendar puts the dates already saved on it, and so does switching a kind of date on: nobody has to
 * find "Sync all". A renewed token does neither, and of several syncs asked for only the newest runs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { buildDefaultProfile } from "../lib/userDefaults";

const TOKENS = { accessToken: "a", refreshToken: "r", expiryTime: 1_900_000_000_000, email: "owner@example.com", scopes: ["https://www.googleapis.com/auth/calendar.events"] };

describe("the dates already saved go on a calendar", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-01T15:00:00Z") });
    vi.stubEnv("OAUTH_ENCRYPTION_KEY", "a".repeat(64));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  async function person(profile: Record<string, unknown> = {}) {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t);
    await t.run((ctx) => ctx.db.insert("userProfiles", { ...buildDefaultProfile(user.userId), ...profile }));
    const asked = () =>
      t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("syncEveryCase")).map((j) => (j.args[0] as { at: number }).at));
    return { t, user, asked };
  }

  it("asks for one sync on connecting, and none when the token is renewed", async () => {
    const { t, user, asked } = await person();
    await user.mutation(api.googleAuth.storeGoogleTokens, TOKENS);
    expect(await asked()).toHaveLength(1);
    await t.mutation(internal.googleAuth.storeGoogleTokensInternal, { userId: user.userId, ...TOKENS });
    expect(await asked()).toHaveLength(1);
  });

  it("asks for none while the person keeps the sync off", async () => {
    const { user, asked } = await person({ calendarSyncEnabled: false });
    await user.mutation(api.googleAuth.storeGoogleTokens, TOKENS);
    expect(await asked()).toHaveLength(0);
  });

  it("asks again when a switch goes on, never when one goes off, and the newest is the one that runs", async () => {
    const { t, user, asked } = await person({ googleCalendarConnected: true, calendarSyncPwd: false, calendarSyncRfe: false });
    await user.mutation(api.users.updateUserProfile, { calendarSyncPwd: true });
    vi.setSystemTime(Date.now() + 1000);
    await user.mutation(api.users.updateUserProfile, { calendarSyncRfe: true });
    expect(await asked()).toHaveLength(2);
    const newest = (await t.query(internal.googleAuth.shouldSyncCalendar, { userId: user.userId })).resyncAt;
    expect(newest).toBe(Math.max(...(await asked())));

    await user.mutation(api.users.updateUserProfile, { calendarSyncRfe: false });
    await user.mutation(api.users.updateUserProfile, { calendarSyncI140: true });
    expect(await asked()).toHaveLength(2);
    await user.mutation(api.users.updateUserProfile, { calendarSyncEnabled: false });
    expect(await asked()).toHaveLength(2);
    await user.mutation(api.users.updateUserProfile, { calendarSyncEnabled: true });
    expect(await asked()).toHaveLength(3);
  });

  it("counts the dates there are to put on: none for a filed case, one for a wage determination that will expire", async () => {
    const { user } = await person({ googleCalendarConnected: true });
    const base = { employerName: "Test Employer Inc", positionTitle: "Engineer", beneficiaryIdentifier: "JD" };
    await user.mutation(api.cases.create, { ...base, caseStatus: "eta9089", progressStatus: "filed", eta9089FilingDate: "2026-06-01" });
    expect(await user.query(api.cases.getCasesWithEventsCount, {})).toEqual({ caseCount: 0, estimatedEventCount: 0, ahead: 0 });
    await user.mutation(api.cases.create, { ...base, caseStatus: "recruitment", progressStatus: "working", pwdFilingDate: "2026-04-01", pwdDeterminationDate: "2026-10-01", pwdExpirationDate: "2027-06-30" });
    const { ahead } = await user.query(api.cases.getCasesWithEventsCount, {});
    expect(ahead).toBeGreaterThan(0);
    await user.mutation(api.users.updateUserProfile, { calendarSyncPwd: false, calendarSyncFilingWindow: false, calendarSyncRecruitment: false });
    expect((await user.query(api.cases.getCasesWithEventsCount, {})).ahead).toBeLessThan(ahead);
  });
});
