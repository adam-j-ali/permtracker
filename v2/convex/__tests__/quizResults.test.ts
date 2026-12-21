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

  it("counts each answer on its own row, and an answer the quiz doesn't offer counts no answer but still the result", async () => {
    const t = createTestContext();
    const answers = { sponsor: "self", job: null, qualification: "advanced", statements: ["nationalInterest", "exceptional"] };
    expect((await post(t, JSON.stringify({ fits: ["EB2NIW"], from: "perm", answers }))).status).toBe(200);
    expect((await post(t, JSON.stringify({ fits: ["EB2NIW"], from: "perm", answers }))).status).toBe(200);
    const picked = await t.run((ctx) => ctx.db.query("quizAnswers").take(100));
    const counts = Object.fromEntries(picked.map((r) => [`${r.step}:${r.choice}`, r.count]));
    expect(counts).toEqual({
      "sponsor:self": 2,
      "job:not asked": 2,
      "qualification:advanced": 2,
      "statement:nationalInterest": 2,
      "statement:exceptional": 2,
    });
    // A made-up answer: the result counts, no answer row moves.
    const bad = { ...answers, statements: ["a name typed in"] };
    expect((await post(t, JSON.stringify({ fits: ["EB3"], from: "direct", answers: bad }))).status).toBe(200);
    expect((await t.run((ctx) => ctx.db.query("quizAnswers").take(100))).length).toBe(5);
    expect((await rows(t)).map((r) => r.fits).sort()).toEqual(["EB2NIW", "EB3"]);
  });

  it("refuses a malformed or oversized body at the route, before anything is written", async () => {
    const t = createTestContext();
    expect((await post(t, "not json")).status).toBe(400);
    expect((await post(t, JSON.stringify([1, 2]))).status).toBe(400);
    expect((await post(t, JSON.stringify({ fits: "EB1A", from: "perm" }))).status).toBe(400);
    expect((await post(t, JSON.stringify({ fits: [1], from: "perm" }))).status).toBe(400);
    // Room for the answers (600 characters), and no more.
    expect((await post(t, JSON.stringify({ fits: ["EB1A"], from: "x".repeat(700) }))).status).toBe(413);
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

describe("counting a quiz left before its result", () => {
  const left = (t: T) => t.run((ctx) => ctx.db.query("quizAnswers").take(100)).then((r) => r.filter((x) => x.step === "left"));
  const leave = (t: T, body: string) =>
    t.fetch("/quiz/left", { method: "POST", headers: { "Content-Type": "application/json" }, body });

  it("adds one to the day's row for the screen it was left on, and stores nothing else", async () => {
    const t = createTestContext();
    expect((await leave(t, JSON.stringify({ screen: "qualification" }))).status).toBe(200);
    expect((await leave(t, JSON.stringify({ screen: "qualification" }))).status).toBe(200);
    expect((await leave(t, JSON.stringify({ screen: "statements" }))).status).toBe(200);
    const got = (await left(t)).map((r) => ({ choice: r.choice, count: r.count })).sort((a, b) => a.choice.localeCompare(b.choice));
    expect(got).toEqual([{ choice: "qualification", count: 2 }, { choice: "statements", count: 1 }]);
    expect(await rows(t)).toEqual([]);
  });

  it("refuses a screen the quiz doesn't have, a bad body and a long one, counting nothing", async () => {
    const t = createTestContext();
    expect((await leave(t, JSON.stringify({ screen: "result" }))).status).toBe(400);
    expect((await leave(t, JSON.stringify({ screen: 3 }))).status).toBe(400);
    expect((await leave(t, "not json")).status).toBe(400);
    expect((await leave(t, JSON.stringify({ screen: "sponsor", pad: "x".repeat(80) }))).status).toBe(413);
    expect(await left(t)).toEqual([]);
  });

  it("shares the finished quizzes' daily budget", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      expect((await rateLimiter.limit(ctx as never, "quizResultDaily", { count: QUIZ_RESULTS_PER_DAY })).ok).toBe(true);
    });
    expect(await t.mutation(internal.quizResults.recordLeft, { screen: "job" })).toEqual({ ok: false, refused: "budget" });
    expect(await left(t)).toEqual([]);
  });
});
