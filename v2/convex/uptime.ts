/**
 * Every 5 minutes, from outside the server: does permtracker.app answer? The rules are in lib/uptime.ts; the status
 * page draws what's kept here. No alerts: telling the owner is serverWatch's job.
 *
 * It asks the health route (the app is running; never cached) and one light page, both at the public address, as a
 * visitor would reach them. A challenge is left alone and the check counts as not made.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, internalMutation, query } from "./_generated/server";
import { easternDay } from "./lib/time";
import { addCheck, KEEP_DAYS, oldestKept, outcomeOf, type Reply } from "./lib/uptime";

export const CHECKED_URLS = ["https://permtracker.app/api/health", "https://permtracker.app/contact"] as const;
const TIMEOUT_MS = 10_000;
const RETRY_AFTER_MS = 3_000;

async function ask(url: string): Promise<Reply> {
  const gaveUp = new AbortController();
  const timer = setTimeout(() => gaveUp.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { "User-Agent": "permtracker-uptime" }, signal: gaveUp.signal });
    if (res.headers.has("cf-mitigated")) return "challenged";
    await res.arrayBuffer();
    return res.status === 200 ? "answered" : "failed";
  } catch {
    return "failed";
  } finally {
    clearTimeout(timer);
  }
}

/** A failed request is asked once more a few seconds later before it counts. */
async function askTwice(url: string): Promise<Reply> {
  const first = await ask(url);
  if (first !== "failed") return first;
  await new Promise((done) => setTimeout(done, RETRY_AFTER_MS));
  return ask(url);
}

export const check = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const at = Date.now();
    const outcome = outcomeOf(await Promise.all(CHECKED_URLS.map(askTwice)));
    if (outcome === "unchecked") {
      console.warn("[uptime] a challenge met the check, so it isn't counted");
      return null;
    }
    await ctx.runMutation(internal.uptime.record, { at, answered: outcome === "answered" });
    return null;
  },
});

export const record = internalMutation({
  args: { at: v.number(), answered: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { at, answered }) => {
    const day = easternDay(at);
    const row = await ctx.db.query("uptimeDays").withIndex("by_day", (q) => q.eq("day", day)).unique();
    const next = addCheck(row, at, answered);
    if (row) await ctx.db.patch(row._id, next);
    else {
      await ctx.db.insert("uptimeDays", next);
      // A new day: let go of the ones past the 400 kept.
      const old = await ctx.db.query("uptimeDays").withIndex("by_day", (q) => q.lt("day", oldestKept(day))).take(10);
      for (const r of old) await ctx.db.delete(r._id);
    }
    return null;
  },
});

/** The days kept, newest first: counts about this site, and nothing about anyone. */
export const days = query({
  args: {},
  returns: v.array(v.object({ day: v.string(), checks: v.number(), answered: v.number(), longestFailMinutes: v.number() })),
  handler: async (ctx) =>
    (await ctx.db.query("uptimeDays").withIndex("by_day").order("desc").take(KEEP_DAYS)).map((r) => ({
      day: r.day,
      checks: r.checks,
      answered: r.answered,
      longestFailMinutes: r.longestFailMinutes,
    })),
});
