/**
 * The per-caller limit on sign-ups: by account for a signed-in person at their own address, by address for everyone
 * else (convex/lib/signUpLimit.ts).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/ownAddressSwitch", () => ({ OWN_ADDRESS_STARTS_AT_ONCE: true }));

import { internal } from "../_generated/api";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { SUBSCRIBE_IP_LIMIT } from "../lib/alertBudgets";

const ONE_ADDRESS = "203.0.113.7";

async function accountAt(t: ReturnType<typeof createTestContext>, name: string) {
  const user = await createAuthenticatedContext(t, name);
  const email = await t.run(async (ctx) => {
    const own = (await ctx.db.get(user.userId))!.email!;
    await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: own });
    return own.toLowerCase();
  });
  return { user, email };
}

describe("the sign-up limit", () => {
  it("counts two signed-in accounts behind one address separately", async () => {
    const t = createTestContext();
    const first = await accountAt(t, "first");
    const second = await accountAt(t, "second");
    for (let i = 0; i < SUBSCRIBE_IP_LIMIT.limit; i++) {
      await first.user.mutation(internal.digestSignup.subscribe, { email: first.email, ip: ONE_ADDRESS });
    }
    expect(await first.user.mutation(internal.digestSignup.subscribe, { email: first.email, ip: ONE_ADDRESS })).toMatchObject({
      throttled: true,
    });
    const mine = await second.user.mutation(internal.digestSignup.subscribe, { email: second.email, ip: ONE_ADDRESS });
    expect(mine).toMatchObject({
      ok: true,
      started: true,
    });
  });

  it("counts a signed-out caller by address, as before", async () => {
    const t = createTestContext();
    for (let i = 0; i < SUBSCRIBE_IP_LIMIT.limit; i++) {
      await t.mutation(internal.digestSignup.subscribe, { email: `p${i}@example.com`, ip: ONE_ADDRESS });
    }
    expect(await t.mutation(internal.digestSignup.subscribe, { email: "late@example.com", ip: ONE_ADDRESS })).toMatchObject({
      throttled: true,
    });
  });
});
