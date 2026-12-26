import { describe, it, expect } from "vitest";
import {
  createTestContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../../test-utils/convex";
import { internal, api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile } from "../lib/userDefaults";

const FAIL_THRESHOLD = 10;
const FAIL_WINDOW_MS = 30 * 60 * 1000;

/** Seed a user + matching userProfiles row; returns the userId. */
async function seedUserWithProfile(
  t: ReturnType<typeof createTestContext>,
  email: string,
): Promise<Id<"users">> {
  return t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email });
    await ctx.db.insert("userProfiles", buildDefaultProfile(userId));
    return userId;
  });
}

/** Write N auth_fail:login rows for an email inside the live window. */
async function seedAuthFailures(
  t: ReturnType<typeof createTestContext>,
  email: string,
  n: number,
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    for (let i = 0; i < n; i++) {
      await ctx.db.insert("rateLimits", {
        key: `auth_fail:${email}`,
        timestamp: now - i * 1000, // all within the window
        identifier: email,
        action: "auth_fail:login",
      });
    }
  });
}

/** Write a corroborating ip_strike row inside the live window. */
async function seedIpStrike(t: ReturnType<typeof createTestContext>) {
  await t.run(async (ctx) => {
    await ctx.db.insert("rateLimits", {
      key: "ip_strike:203.0.113.7",
      timestamp: Date.now(),
      identifier: "203.0.113.7",
      action: "ip_strike",
    });
  });
}

describe("the question a page from an earlier release still asks before it sends a password", () => {
  it("answers the same for a locked account, an open one and no account", async () => {
    const t = createTestContext();
    const locked = await seedUserWithProfile(t, "locked@example.com");
    await seedUserWithProfile(t, "active@example.com");
    await t.run(async (ctx) => {
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", locked)).unique();
      await ctx.db.patch(profile!._id, { suspendedAt: Date.now(), suspendedReason: "spam from two addresses" });
    });
    for (const email of ["locked@example.com", "active@example.com", "nobody@example.com"]) {
      expect(await t.query(api.abuseDetection.checkEmailSuspension, { email })).toEqual({ suspended: false, reason: null });
    }
  });
});

describe("recordAuthFailure: the warning to the admin", () => {
  setupSchedulerTests();

  const PERSON = "person@example.com";
  const profileOf = (t: ReturnType<typeof createTestContext>, userId: Id<"users">) =>
    t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique());
  const warnings = (t: ReturnType<typeof createTestContext>) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((f) => f.name.includes("sendAdminNotificationEmail")),
    );
  const refuse = (t: ReturnType<typeof createTestContext>, email = PERSON) =>
    t.mutation(internal.abuseDetection.recordAuthFailure, { email, action: "login" });

  it("warns on the tenth refusal beside a flooding address, and leaves the account open", async () => {
    const t = createTestContext();
    const userId = await seedUserWithProfile(t, PERSON);
    const before = await profileOf(t, userId);
    await seedAuthFailures(t, PERSON, FAIL_THRESHOLD - 1);
    await seedIpStrike(t);

    expect(await refuse(t)).toEqual({ warned: true });
    expect(await warnings(t)).toHaveLength(1);
    expect(await profileOf(t, userId)).toEqual(before);
    await finishScheduledFunctions(t);
  });

  it("warns once an hour at most for one address", async () => {
    const t = createTestContext();
    await seedUserWithProfile(t, PERSON);
    await seedAuthFailures(t, PERSON, FAIL_THRESHOLD);
    await seedIpStrike(t);
    expect(await refuse(t)).toEqual({ warned: true });
    expect(await refuse(t)).toEqual({ warned: false });

    await t.run(async (ctx) => {
      const row = await ctx.db.query("rateLimits").withIndex("by_key_and_timestamp", (q) => q.eq("key", `auth_warned:${PERSON}`)).unique();
      await ctx.db.patch(row!._id, { timestamp: Date.now() - 61 * 60_000 });
    });
    expect(await refuse(t)).toEqual({ warned: true });
    await finishScheduledFunctions(t);
  });

  it("says nothing under ten refusals, without a flooding address, or for an address with no account", async () => {
    const few = createTestContext();
    await seedUserWithProfile(few, PERSON);
    await seedAuthFailures(few, PERSON, FAIL_THRESHOLD - 2);
    await seedIpStrike(few);
    expect(await refuse(few)).toEqual({ warned: false });

    const alone = createTestContext();
    await seedUserWithProfile(alone, PERSON);
    await seedAuthFailures(alone, PERSON, FAIL_THRESHOLD);
    await alone.run((ctx) =>
      ctx.db.insert("rateLimits", {
        key: "ip_strike:203.0.113.7",
        timestamp: Date.now() - FAIL_WINDOW_MS - 60_000,
        identifier: "203.0.113.7",
        action: "ip_strike",
      }),
    );
    expect(await refuse(alone)).toEqual({ warned: false });

    const nobody = createTestContext();
    await seedAuthFailures(nobody, "nobody@example.com", FAIL_THRESHOLD);
    await seedIpStrike(nobody);
    expect(await refuse(nobody, "nobody@example.com")).toEqual({ warned: false });
  });

  it("records the failure row even when it doesn't warn", async () => {
    const t = createTestContext();
    await seedUserWithProfile(t, "logged@example.com");

    await t.mutation(internal.abuseDetection.recordAuthFailure, {
      email: "logged@example.com",
      action: "password_reset",
    });
    await finishScheduledFunctions(t);

    const rows = await t.run((ctx) =>
      ctx.db
        .query("rateLimits")
        .filter((q) => q.eq(q.field("action"), "auth_fail:password_reset"))
        .collect(),
    );
    expect(rows.length).toBe(1);
    expect(rows[0]!.identifier).toBe("logged@example.com");
  });
});

describe("the service notice's list", () => {
  it("leaves out an account that's locked now, and keeps one whose lock has run out", async () => {
    const t = createTestContext();
    for (const [email, until] of [["locked@example.com", Date.now() + 60_000], ["over@example.com", Date.now() - 60_000]] as const) {
      const userId = await seedUserWithProfile(t, email);
      await t.run(async (ctx) => {
        await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: email });
        const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).unique();
        await ctx.db.patch(p!._id, { suspendedAt: Date.now() - 120_000, suspendedReason: "spam", suspendedUntil: until });
      });
    }
    expect((await t.query(internal.admin.passwordAccountRecipients, {})).map((r) => r.email)).toEqual(["over@example.com"]);
  });
});
