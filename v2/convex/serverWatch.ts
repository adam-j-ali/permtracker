/**
 * Every 15 minutes, from outside the server: is it still reporting, does its
 * database answer, and is its disk nearly full? Emails the owner when the
 * answer changes (start, every 6 hours while it lasts, recovery); the database
 * not answering mails only on the second check in a row. The rules and the
 * reason this lives off the server: convex/lib/serverWatch.ts. Each kind's
 * channel is the routing list's (scripts/data/alert_routes.json).
 *
 * Runs only where SERVER_WATCH=on (production). The development deployment's
 * database is the retired Turso copy, whose health report is weeks old, so it
 * would alarm forever.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { cleared, pushPhone, stamp, started } from "./lib/phonePush";
import { one } from "./lib/publicMirror";
import { judgeReceipts, RECEIPTS_LOOKED } from "./lib/receiptWatch";
import { type HealthRow, judge, mailsNow, pushFor, RECEIPTS_TODO, routeOfReason, step, type WatchMail } from "./lib/serverWatch";

export const check = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (process.env.SERVER_WATCH !== "on") return null;
    const now = Date.now();
    let row: HealthRow | null = null;
    let readError: string | undefined;
    try {
      row = (await one("SELECT computed_at, json FROM perm_docs WHERE key = 'server_health'")) as HealthRow | null;
    } catch (e) {
      readError = e instanceof Error ? e.message : String(e);
    }
    const reason = judge(row, now, readError);
    const mail = await ctx.runMutation(internal.serverWatch.record, { key: "server", reason, now });
    // Sent only when the routing list sends its kind as it happens; otherwise the row is its record (the admin page).
    if (mail && mailsNow(mail)) {
      const subject = mail.kind === "clear"
        ? "PERM Tracker server: reporting again"
        : `PERM Tracker server: ${mail.kind === "still" ? "still needs a look" : "needs a look"}`;
      const when = new Date(now).toLocaleString("en-US", {
        timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit", timeZoneName: "short",
      });
      const body = mail.kind === "clear"
        ? `As of ${when}, the server's health report is fresh again and its disk has room. It had been: ${mail.reason}.`
        : `As of ${when}, ${mail.reason}.\n\nThis check runs on Convex, outside the server, every 15 minutes, so it works when the server itself can't report. The server's own alarm (permtracker-alarm) covers the disk, memory and failed jobs from inside. It emails again every 6 hours while this lasts, and once when it clears.`;
      await ctx.scheduler.runAfter(0, internal.notificationActions.sendAdminNotificationEmail, {
        subject, body, route: routeOfReason(mail.reason),
      });
      // The phone, after the email: a push that fails is logged, and the email has the same news.
      await push(mail, "The server is reporting again and its disk has room");
    }
    return null;
  },
});

async function push(mail: NonNullable<WatchMail>, fine: string): Promise<void> {
  const p = pushFor(mail);
  if (!p) return;
  const message = p.level === "clear" ? cleared(fine, mail.since) : started(`${sentence(mail.reason)}.`, mail.since, p.todo);
  const sent = await pushPhone(p.title, message, p.level, process.env.NTFY_TOPIC);
  if (!sent.ok) console.error(`[serverWatch] push not sent: ${sent.why}`);
}

const sentence = (reason: string) => `${reason.charAt(0).toUpperCase()}${reason.slice(1)}`;

/**
 * Every 15 minutes too: are the followed receipts still being checked (convex/lib/receiptWatch.ts)? The machine that
 * checks them can't say when it has stopped, so the receipts' own times are read here. Once when it starts, once when
 * it's fixed.
 */
export const checkReceipts = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    if (process.env.SERVER_WATCH !== "on") return null;
    const now = Date.now();
    const found = judgeReceipts(await ctx.runQuery(internal.serverWatch.receiptChecks, {}), now);
    const mail = await ctx.runMutation(internal.serverWatch.record, {
      key: "receipts", reason: found?.reason ?? null, now, startedAt: found?.since,
    });
    if (!mail || !mailsNow(mail)) return null;
    const over = mail.kind === "clear";
    await ctx.scheduler.runAfter(0, internal.notificationActions.sendAdminNotificationEmail, {
      subject: over ? "Receipt alerts: updating again" : "Receipt alerts: stopped updating",
      body: over
        ? `The followed USCIS receipts are being checked again, as of ${stamp(now)}. They had stopped ${stamp(mail.since)}.`
        : `${sentence(mail.reason)}. The last round was ${stamp(mail.since)}, so nobody following a receipt hears of a change until this is fixed.\n\n${RECEIPTS_TODO}\n\nThis check runs on Convex every 15 minutes and reads each receipt's own last check, so it works when the job that sends them runs on time and sends nothing.`,
      route: routeOfReason(mail.reason),
    });
    await push(mail, "The followed USCIS receipts are being checked again");
    return null;
  },
});

/** When the oldest follows were last checked (or first followed, never checked): times only, no receipt. */
export const receiptChecks = internalQuery({
  args: {},
  returns: v.array(v.number()),
  handler: async (ctx) =>
    (await ctx.db.query("uscisReceipts").take(RECEIPTS_LOOKED)).filter((r) => r.watchers > 0).map((r) => r.checkedAt ?? r._creationTime),
});

export const record = internalMutation({
  args: {
    key: v.union(v.literal("server"), v.literal("receipts")),
    reason: v.union(v.string(), v.null()),
    now: v.number(),
    /** When the trouble began, for a check that knows; else now. */
    startedAt: v.optional(v.number()),
  },
  returns: v.union(
    v.null(),
    v.object({
      kind: v.union(v.literal("start"), v.literal("still"), v.literal("clear")),
      reason: v.string(),
      since: v.number(),
    }),
  ),
  handler: async (ctx, { key, reason, now, startedAt }) => {
    const row = await ctx.db.query("serverWatch").withIndex("by_key", (q) => q.eq("key", key)).unique();
    const prev = row
      ? { down: row.down, since: row.since, mailedAt: row.mailedAt, reason: row.reason, pendingSince: row.pendingSince,
          pendingReason: row.pendingReason, blips: row.blips }
      : null;
    const { next, mail } = step(prev, reason, now, startedAt);
    if (row) await ctx.db.patch(row._id, next);
    else await ctx.db.insert("serverWatch", { key, ...next });
    return mail;
  },
});
