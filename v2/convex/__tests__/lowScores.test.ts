import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { tellLowScore } from "../lowScores";

/** Every low score is told to the owner on its own, once, with the private note; a good or withdrawn one never is. */

type T = ReturnType<typeof createTestContext>;
const review = (t: T, rating: number, extra: Record<string, unknown> = {}) =>
  t.run((ctx) => ctx.db.insert("siteReviews", { rating, text: "", name: "Anonymous", status: "pending", source: "site", createdAt: Date.now(), ...extra }));
const claim = (t: T, id: Awaited<ReturnType<typeof review>>) => t.mutation(internal.lowScores.claim, { about: { review: id } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a low score", () => {
  it("is scheduled at 3 stars or fewer, never above", async () => {
    const t = createTestContext();
    const id = await review(t, 2);
    await t.run(async (ctx) => {
      await tellLowScore(ctx, 4, { review: id });
      await tellLowScore(ctx, 3, { review: id });
    });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.filter((j) => j.name.includes("lowScores"))).toHaveLength(1);
  });

  it("is told each on its own the same day, once each, and again when a private note follows", async () => {
    const t = createTestContext();
    const [first, second] = [await review(t, 1), await review(t, 2, { text: "Too slow" })];
    expect(await claim(t, first)).toMatchObject({ score: 1, note: "" });
    expect(await claim(t, second)).toMatchObject({ score: 2, words: "Too slow" });
    expect(await claim(t, first)).toBeNull();
    await t.run((ctx) => ctx.db.patch(first, { privateNote: "The alert came a day late" }));
    expect(await claim(t, first)).toMatchObject({ note: "The alert came a day late" });
  });

  it("says nothing once it was raised, declined or taken back", async () => {
    const t = createTestContext();
    const [raised, declined, gone] = [await review(t, 5), await review(t, 1, { status: "declined" }), await review(t, 1)];
    await t.run((ctx) => ctx.db.delete(gone));
    for (const id of [raised, declined, gone]) expect(await claim(t, id)).toBeNull();
  });

  it("goes to the admin's own linked chat, and to nobody else's", async () => {
    vi.stubEnv("ADMIN_EMAIL", "owner@example.test");
    const t = createTestContext();
    const chat = () => t.query(internal.lowScores.ownerChat, {});
    const link = (email: string, chatId?: string) =>
      t.run(async (ctx) => {
        const userId = await ctx.db.insert("users", { email });
        return ctx.db.insert("telegramAccounts", { userId, chatId, createdAt: Date.now() });
      });
    await link("someone@example.test", "111");
    expect(await chat()).toBeNull();
    const own = await link("owner@example.test");
    expect(await chat()).toBeNull();
    await t.run((ctx) => ctx.db.patch(own, { chatId: "222" }));
    expect(await chat()).toBe("222");
    vi.unstubAllEnvs();
  });
});
