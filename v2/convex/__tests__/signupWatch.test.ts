// @vitest-environment edge-runtime
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import { createTestContext } from "../../test-utils/convex";

const HOUR = 3_600_000;

describe("the hourly sign-up watch", () => {
  it("emails about the way in that stopped, counts only confirmed email accounts, and names nobody", async () => {
    const t = createTestContext();
    const made = Date.now();
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert("users", { email: "reader@example.com" });
      for (let i = 0; i < 28; i++) {
        await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: `p${i}@example.com`, emailVerified: `p${i}@example.com` });
        // Unfinished sign-ups are no sign that sign-up works, and no pace either.
        if (i < 5) await ctx.db.insert("authAccounts", { userId, provider: "google", providerAccountId: `g${i}` });
        await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: `u${i}@example.com` });
      }
    });
    const sent = async () =>
      (await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((j) => j.name.includes("sendAdminNotificationEmail"));

    // 28 in 14 days is 2 a day: quiet after 96 hours, not before.
    await t.mutation(internal.signupWatch.check, { now: made + 90 * HOUR });
    expect(await sent()).toHaveLength(0);
    for (let h = 91; h <= 110; h++) await t.mutation(internal.signupWatch.check, { now: made + h * HOUR });
    const jobs = await sent();
    expect(jobs).toHaveLength(1);
    const mail = jobs[0]!.args[0] as { subject: string; body: string; route: string };
    expect(mail.subject).toMatch(/^Nobody has signed up by email for 9\d hours$/);
    expect(mail.route).toBe("notice.signup-quiet");
    expect(JSON.stringify(mail)).not.toContain("@example.com");
  });
});
