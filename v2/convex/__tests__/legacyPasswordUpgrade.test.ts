import { Scrypt } from "lucia";
import { describe, expect, it } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { hashPassword } from "../lib/passwordHash";

// An older Scrypt hash is checked in the sign-in action, outside the library's own check, so each check must use up one
// of the account's sign-in attempts first, under the library's limit (10 an hour), or guesses would be unlimited.
async function legacyAccount() {
  const t = createTestContext();
  const legacy = await new Scrypt().hash("old password 1");
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { email: "pat@example.com" });
    await ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: "pat@example.com", secret: legacy });
  });
  return { t, legacy };
}

describe("an older password hash's upgrade at sign-in", () => {
  it("allows 10 attempts an hour, then none", async () => {
    const { t } = await legacyAccount();
    for (let i = 0; i < 10; i++) {
      expect(await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" })).not.toBeNull();
    }
    expect(await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" })).toBeNull();
  });

  it("swaps the hash and gives the attempts back after a right password", async () => {
    const { t, legacy } = await legacyAccount();
    for (let i = 0; i < 9; i++) await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" });
    const secret = await hashPassword("old password 1");
    expect(await t.mutation(internal.users.upgradePasswordHash, { email: "pat@example.com", previous: legacy, secret })).toBe(true);
    const left = await t.run(async (ctx) => ctx.db.query("authRateLimits").collect());
    expect(left).toHaveLength(0);
    // Upgraded: nothing older left to check, so no attempt is used.
    expect(await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" })).toBeNull();
  });

  it("gives the attempts back once a reset has set a new password, and touches no other account's", async () => {
    const { t } = await legacyAccount();
    for (let i = 0; i < 10; i++) await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" });
    const keep = await t.run(async (ctx) => {
      const account = (await ctx.db.query("authAccounts").first())!;
      return ctx.db.insert("authSessions", { userId: account.userId, expirationTime: Date.now() + 1e9 });
    });
    await t.mutation(internal.users.afterPasswordReset, { email: "someone-else@example.com", keep });
    expect(await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" })).toBeNull();
    await t.mutation(internal.users.afterPasswordReset, { email: "pat@example.com", keep });
    expect(await t.mutation(internal.users.legacyPasswordAttempt, { email: "pat@example.com" })).not.toBeNull();
  });

  it("never swaps a hash that changed since it was checked", async () => {
    const { t } = await legacyAccount();
    const secret = await hashPassword("x password 9");
    expect(await t.mutation(internal.users.upgradePasswordHash, { email: "pat@example.com", previous: "other:hash", secret })).toBe(false);
  });
});
