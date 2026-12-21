/**
 * The green card quiz's anonymous count: a finished quiz adds one to its day's row for its result and opening page;
 * anything that isn't a result the quiz can show, or a page on the fixed list, writes nothing, at the route and below
 * it; and the global daily budget stops the count past its limit, leaving nothing behind.
 *
 * @module
 */

import { describe, expect, it } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { QUIZ_RESULTS_PER_DAY, rateLimiter } from "../rateLimitConfig";

type T = ReturnType<typeof createTestContext>;

const rows = (t: T) => t.run((ctx) => ctx.db.query("quizResults").take(100));
const post = (t: T, body: string) =>
  t.fetch("/quiz/result", { method: "POST", headers: { "Content-Type": "application/json" }, body });

describe("counting a finished quiz", () => {
  it("adds one to the day's row for its result and opening page, in the quiz's order", async () => {
    const t = createTestContext();
    expect(await t.mutation(internal.quizResults.record, { fits: ["EB2NIW", "EB1A"], from: "perm" })).toEqual({ ok: true });
    expect((await post(t, JSON.stringify({ fits: ["EB1A", "EB2NIW"], from: "perm" }))).status).toBe(200);
    expect((await post(t, JSON.stringify({ fits: [], from: "direct" }))).status).toBe(200);
    const got = (await rows(t)).map((r) => ({ fits: r.fits, from: r.from, count: r.count }));
    expect(got).toEqual(
      expect.arrayContaining([
        { fits: "EB1A,EB2NIW", from: "perm", count: 2 },
        { fits: "none", from: "direct", count: 1 },
      ]),
    );
    expect(got).toHaveLength(2);
    // An Eastern day, nothing finer.
    expect((await rows(t)).every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.day))).toBe(true);
  });

  it("writes nothing for a code the quiz doesn't have, a code twice, or a page off the list", async () => {
    const t = createTestContext();
    for (const args of [
      { fits: ["EB5"], from: "perm" },
      { fits: ["EB1A", "EB1A"], from: "perm" },
      { fits: ["EB1A"], from: "reddit" },
      { fits: ["EB1A"], from: "" },
    ]) {
      expect(await t.mutation(internal.quizResults.record, args)).toEqual({ ok: false, refused: "input" });
    }
    expect(await rows(t)).toEqual([]);
  });

  it("refuses a malformed or oversized body at the route, before anything is written", async () => {
    const t = createTestContext();
    expect((await post(t, "not json")).status).toBe(400);
    expect((await post(t, JSON.stringify([1, 2]))).status).toBe(400);
    expect((await post(t, JSON.stringify({ fits: "EB1A", from: "perm" }))).status).toBe(400);
    expect((await post(t, JSON.stringify({ fits: [1], from: "perm" }))).status).toBe(400);
    expect((await post(t, JSON.stringify({ fits: ["EB1A"], from: "x".repeat(300) }))).status).toBe(413);
    expect((await post(t, JSON.stringify({ fits: ["NOPE"], from: "perm" }))).status).toBe(400);
    expect(await rows(t)).toEqual([]);
  });

  it("stops counting past the day's budget, and the refused finish leaves nothing behind", async () => {
    const t = createTestContext();
    // All but one of the day's budget spent, in one call.
    await t.run(async (ctx) => {
      const spent = await rateLimiter.limit(ctx as never, "quizResultDaily", { count: QUIZ_RESULTS_PER_DAY - 1 });
      expect(spent.ok).toBe(true);
    });
    expect(await t.mutation(internal.quizResults.record, { fits: ["EB3"], from: "bulletin" })).toEqual({ ok: true });
    expect(await t.mutation(internal.quizResults.record, { fits: ["EB2"], from: "bulletin" })).toEqual({ ok: false, refused: "budget" });
    expect((await post(t, JSON.stringify({ fits: ["EB3"], from: "bulletin" }))).status).toBe(429);
    const got = await rows(t);
    expect(got.map((r) => ({ fits: r.fits, count: r.count }))).toEqual([{ fits: "EB3", count: 1 }]);
  });
});
