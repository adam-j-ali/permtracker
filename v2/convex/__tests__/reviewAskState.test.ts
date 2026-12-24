/** Whether the app may ask for a rating: never a person whose address has already rated or reviewed, from anywhere. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";

const EMAIL = "Asked@example.com";
const originalFetch = global.fetch;

beforeEach(() => {
  global.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  global.fetch = originalFetch;
});

async function person(email: string | undefined = EMAIL) {
  const t = trackedTestContext();
  const id = await t.run((ctx) => ctx.db.insert("users", email ? { email } : {}));
  return { t, id, me: t.withIdentity({ subject: id }) };
}

describe("asking a person for a rating", () => {
  it("hasn't rated: says so, with the day the account was made", async () => {
    const { t, id, me } = await person();
    const made = await t.run(async (ctx) => (await ctx.db.get(id as Id<"users">))!._creationTime);
    expect(await me.query(api.siteReviews.askState, {})).toEqual({ since: made, rated: false });
  });

  it("a tap in the app counts as rated", async () => {
    const { me } = await person();
    await me.mutation(api.siteReviews.tapFromApp, { rating: 5 });
    expect((await me.query(api.siteReviews.askState, {}))?.rated).toBe(true);
  });

  it("a tap in an email counts, whatever the address's capitals; someone else's doesn't", async () => {
    const { t, me } = await person();
    await t.mutation(internal.siteReviews.recordTap, { email: "other@example.com", score: 5, via: "welcome-email", ip: "1" });
    expect((await me.query(api.siteReviews.askState, {}))?.rated).toBe(false);
    await t.mutation(internal.siteReviews.recordTap, { email: "asked@example.com", score: 2, via: "welcome-email", ip: "1" });
    expect((await me.query(api.siteReviews.askState, {}))?.rated).toBe(true);
  });

  it("nobody signed in, no address, or an account being deleted: no answer, so no ask", async () => {
    const { t, id, me } = await person();
    expect(await t.query(api.siteReviews.askState, {})).toBeNull();
    await me.mutation(api.users.ensureUserProfile, {});
    await t.run(async (ctx) => {
      const p = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", id as Id<"users">)).unique();
      await ctx.db.patch(p!._id, { deletedAt: Date.now() + 86_400_000 });
    });
    expect(await me.query(api.siteReviews.askState, {})).toBeNull();
  });
});
