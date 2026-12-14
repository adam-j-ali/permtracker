/**
 * The evening newsworthy email, to the owner only.
 *
 * `newsworthy.yml` runs `scripts/newsworthy.py` at about 8:30 PM Eastern and,
 * only when something moved since the morning report, calls `send` with the
 * lines. The mail goes through `sendOwnerMail` (the free mail Worker, Resend's
 * high-priority room as the fallback), never Resend's list budget, and to the
 * admin address alone.
 *
 * Returns only a boolean: the GitHub log prints what this returns, and that
 * log is public.
 */
import { render } from "react-email";
import { v } from "convex/values";

import { AdminEmail } from "../src/emails/AdminEmail";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { getSecurityAlertEmail } from "./lib/admin";
import { getResend } from "./lib/email";
import { createLogger } from "./lib/logging";
import { newsBody, newsKey, newsPush, newsSubject, readNews } from "./lib/newsworthyEmail";
import { pushPhone } from "./lib/phonePush";
import { sendOwnerMail } from "./lib/ownerMail";

const log = createLogger("newsworthy");

export const send = internalAction({
  args: { news: v.any() },
  returns: v.object({ emailed: v.boolean() }),
  handler: async (ctx, args) => {
    const news = readNews(args.news);
    if (!news) throw new Error("newsworthy: unreadable input");
    if (news.lines.length === 0) return { emailed: false };
    const to = getSecurityAlertEmail();
    if (!to) {
      log.error("newsworthy: no admin address configured");
      return { emailed: false };
    }
    const subject = newsSubject(news);
    const body = newsBody(news);
    const html = await render(AdminEmail({ recipientName: "Admin", subject, body, kind: "notice" }));
    const { error } = await sendOwnerMail(ctx, "newsworthy", getResend(), { to, subject, html, text: body });
    if (error) {
      log.error("newsworthy: send failed", { error: error.message });
      return { emailed: false };
    }
    return { emailed: true };
  },
});

/** How many days of pushed keys are kept; older rows go as new ones are written. */
const PUSHED_KEEP_DAYS = 7;
const PRUNE_BATCH = 100;

/** The keys already pushed on `day`. */
export const pushedOn = internalQuery({
  args: { day: v.string() },
  returns: v.array(v.string()),
  handler: async (ctx, { day }) => {
    const rows = await ctx.db
      .query("newsworthyPushes")
      .withIndex("by_day_key", (q) => q.eq("day", day))
      .take(500);
    return rows.map((r) => r.key);
  },
});

/** Remember the keys just pushed, and drop rows older than a week. */
export const recordPushed = internalMutation({
  args: { day: v.string(), keys: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { day, keys }) => {
    for (const key of keys) await ctx.db.insert("newsworthyPushes", { day, key });
    const cutoff = new Date(Date.parse(`${day}T12:00:00Z`) - PUSHED_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
    const old = await ctx.db
      .query("newsworthyPushes")
      .withIndex("by_day_key", (q) => q.lt("day", cutoff))
      .take(PRUNE_BATCH);
    for (const row of old) await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * The daytime check's push to the owner's phone: `newsworthy.yml` runs `scripts/newsworthy.py` each hour from 9 AM
 * to 7 PM Eastern and hands over the day's lines so far; this pushes only the ones not pushed yet today (one push a
 * run, the first few lines and a count), so a move worth telling reaches the phone within the hour. The 8:30 PM
 * email still carries the whole day, so the phone is never the only place an item goes. A push ntfy refuses records
 * nothing, and the next hour tries again.
 *
 * Returns only a boolean: the GitHub log prints what this returns, and that log is public.
 */
export const push = internalAction({
  args: { news: v.any() },
  returns: v.object({ pushed: v.boolean() }),
  handler: async (ctx, args) => {
    const news = readNews(args.news);
    if (!news) throw new Error("newsworthy: unreadable input");
    if (news.lines.length === 0) return { pushed: false };
    const already = new Set(await ctx.runQuery(internal.newsworthy.pushedOn, { day: news.day }));
    const fresh: string[] = [];
    const keys: string[] = [];
    for (const line of news.lines) {
      const key = newsKey(line);
      if (already.has(key) || keys.includes(key)) continue;
      fresh.push(line);
      keys.push(key);
    }
    if (fresh.length === 0) return { pushed: false };
    const { title, message } = newsPush(fresh);
    const sent = await pushPhone(title, message, "high", process.env.NTFY_TOPIC);
    if (!sent.ok) {
      log.error("newsworthy: push not sent", { why: sent.why });
      return { pushed: false };
    }
    await ctx.runMutation(internal.newsworthy.recordPushed, { day: news.day, keys });
    return { pushed: true };
  },
});
