/**
 * The admin suspends an account by its email address (the security page's form): only the admin can, the address is
 * matched however it was typed, and an unknown address says so without suspending anyone.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { buildDefaultProfile } from "../lib/userDefaults";

const ADMIN = "admin@suspend-test.com";
let prev: string | undefined;
beforeAll(() => {
  prev = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = ADMIN;
});
afterAll(() => {
  if (prev === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = prev;
});

async function seed() {
  const t = createTestContext();
  const ids = await t.run(async (ctx) => {
    const admin = await ctx.db.insert("users", { email: ADMIN });
    const user = await ctx.db.insert("users", { email: "spam@example.com" });
    await ctx.db.insert("userProfiles", buildDefaultProfile(user));
    return { admin, user };
  });
  return { t, ...ids };
}

describe("suspending an account by email", () => {
  it("suspends the account the address belongs to, typed in any case, for the days given", async () => {
    const { t, admin, user } = await seed();
    const as = t.withIdentity({ subject: admin, email: ADMIN });
    await as.mutation(api.adminSecurity.adminSuspendByEmail, { email: "  Spam@Example.com ", reason: "spam sign-ups", days: 7 });
    const profile = await t.run((ctx) => ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", user)).unique());
    expect(profile?.suspendedReason).toBe("spam sign-ups");
    expect((profile?.suspendedUntil ?? 0) - (profile?.suspendedAt ?? 0)).toBe(7 * 86_400_000);
  });

  it("refuses anyone but the admin, and names an address it can't find", async () => {
    const { t, admin, user } = await seed();
    const other = t.withIdentity({ subject: user, email: "spam@example.com" });
    await expect(other.mutation(api.adminSecurity.adminSuspendByEmail, { email: "spam@example.com", reason: "x" })).rejects.toThrow(/Admin/);
    const as = t.withIdentity({ subject: admin, email: ADMIN });
    await expect(as.mutation(api.adminSecurity.adminSuspendByEmail, { email: "nobody@example.com", reason: "x" })).rejects.toThrow(/No account/);
  });

  it("lists a locked account however many accounts came before it", async () => {
    const { t, admin } = await seed();
    await t.run(async (ctx) => {
      for (let i = 0; i < 510; i++) {
        const u = await ctx.db.insert("users", { email: `person${i}@example.com` });
        await ctx.db.insert("userProfiles", buildDefaultProfile(u));
      }
      const last = await ctx.db.insert("users", { email: "newest@example.com" });
      await ctx.db.insert("userProfiles", buildDefaultProfile(last));
    });
    const as = t.withIdentity({ subject: admin, email: ADMIN });
    await as.mutation(api.adminSecurity.adminSuspendByEmail, { email: "newest@example.com", reason: "spam sign-ups", days: 7 });
    expect((await as.query(api.adminSecurity.listFlaggedUsers, {})).map((u) => u.email)).toEqual(["newest@example.com"]);
    expect((await as.query(api.adminSecurity.getSecuritySummary, {})).flaggedUsers).toBe(1);
  });
});
