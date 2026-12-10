/**
 * The onboarding sample case is a PERM case part-way through recruitment, as a firm would hold it: useful to someone
 * managing cases, confusing to someone waiting on their own green card. The waiting side never gets one, and one
 * already made for a waiting account goes (`removeWaitingSamples`); the managing side keeps its sample.
 */
import { describe, it, expect } from "vitest";
import { createTestContext, createAuthenticatedContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { MANAGING_ROLE, OWN_CASE_ROLE } from "../lib/audience";

async function account(t: ReturnType<typeof createTestContext>, name: string, jobTitle: string) {
  const authT = await createAuthenticatedContext(t, name);
  const userId = authT.userId as Id<"users">;
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId,
      userType: "individual",
      jobTitle,
      emailNotificationsEnabled: true,
      smsNotificationsEnabled: false,
      pushNotificationsEnabled: false,
      urgentDeadlineDays: 7,
      reminderDaysBefore: [1, 3, 7, 14, 30],
      emailDeadlineReminders: true,
      emailStatusUpdates: false,
      emailRfeAlerts: true,
      emailWeeklyDigest: true,
      quietHoursEnabled: false,
      timezone: "America/New_York",
      calendarSyncEnabled: false,
      calendarSyncPwd: false,
      calendarSyncEta9089: false,
      calendarSyncI140: false,
      calendarSyncRfe: false,
      calendarSyncRfi: false,
      calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false,
      googleCalendarConnected: false,
      gmailConnected: false,
      casesSortBy: "updatedAt",
      casesSortOrder: "desc",
      casesPerPage: 12,
      dismissedDeadlines: [],
      darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false,
      createdAt: now,
      updatedAt: now,
    });
  });
  return { authT, userId };
}

async function liveSamples(t: ReturnType<typeof createTestContext>, userId: Id<"users">) {
  return await t.run(async (ctx) =>
    (await ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", userId)).collect()).filter(
      (c) => c.isSample === true && c.deletedAt === undefined,
    ),
  );
}

describe("the sample case is the managing side's alone", () => {
  it("makes no sample case for someone waiting on their own case", async () => {
    const t = createTestContext();
    const { authT, userId } = await account(t, "Waiting Person", OWN_CASE_ROLE);
    await authT.mutation(api.onboarding.createSampleCase, {});
    expect(await liveSamples(t, userId)).toHaveLength(0);
  });

  it("still makes one for someone managing cases", async () => {
    const t = createTestContext();
    const { authT, userId } = await account(t, "Case Manager", MANAGING_ROLE);
    await authT.mutation(api.onboarding.createSampleCase, {});
    expect(await liveSamples(t, userId)).toHaveLength(1);
  });

  it("removes a sample already made for a waiting account, and leaves a managing account's", async () => {
    const t = createTestContext();
    // Both made before the rule: each gets its sample on the managing side, then one turns out to be waiting.
    const waiting = await account(t, "Waiting Earlier", MANAGING_ROLE);
    const managing = await account(t, "Managing Earlier", MANAGING_ROLE);
    await waiting.authT.mutation(api.onboarding.createSampleCase, {});
    await managing.authT.mutation(api.onboarding.createSampleCase, {});
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", waiting.userId)).first();
      await ctx.db.patch(profile!._id, { jobTitle: OWN_CASE_ROLE });
    });
    const r = await t.mutation(internal.onboarding.removeWaitingSamples, {});
    expect(r.removed).toBe(1);
    expect(await liveSamples(t, waiting.userId)).toHaveLength(0);
    expect(await liveSamples(t, managing.userId)).toHaveLength(1);
  });
});
