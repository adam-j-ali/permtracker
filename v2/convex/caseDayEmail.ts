/**
 * One email a day of the changes DOL and USCIS made to an account's cases, for an account that picked "Once a day"
 * (FIRM_DAY_EMAIL_ON). convex/lib/caseChangeNotice.ts marks each change as it happens; this run, after DOL's evening
 * check, claims an account's waiting changes and sends them in one. Claiming them and charging the pool happen in one
 * transaction, so a run that happens twice sends once, and no account gets two on one day. Nothing waiting, nothing sent.
 *
 * @module convex/caseDayEmail
 */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { CaseDay } from "../src/emails/CaseDay";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { isEmailVerified } from "./lib/auth";
import { byDecisionThenNewest, CASE_DAY_ROWS_SHOWN, caseDayRow, caseDaySubject, type DayChange, lastMoves } from "./lib/caseDay";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { htmlAndText } from "./lib/emailRender";
import { recordError } from "./lib/errorRecording";
import { loggers } from "./lib/logging";
import { buildUserNotificationPrefs, notificationRef, shouldSendEmail } from "./lib/notificationHelpers";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { easternDay, easternHour } from "./lib/time";

const log = loggers.email;

/** The Eastern hour the run sends in: after DOL's evening check (8:10 PM) and the watched cases' check. */
const SEND_HOUR = 21;
/** The changes one claim takes; an account with more has the rest the next day. */
const CLAIM_MAX = 200;
/** The waiting changes one run looks through for accounts. */
const SCAN_MAX = 4_000;
const STAGGER_MS = 1_000;

const rowValidator = v.object({
  name: v.string(),
  status: v.string(),
  from: v.union(v.string(), v.null()),
  tint: v.union(v.literal("good"), v.literal("wait"), v.literal("aside"), v.literal("bad"), v.literal("withdrawn"), v.literal("flat")),
  answer: v.union(v.string(), v.null()),
});

/** The accounts with a change waiting, the longest wait first, so a day the pool runs out leaves out the newest. */
export const waitingAccounts = internalQuery({
  args: {},
  returns: v.array(v.id("users")),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("notifications")
      .withIndex("by_day_email", (q) => q.eq("dayEmailWaiting", true))
      .take(SCAN_MAX);
    return [...new Set(rows.sort((a, b) => a.createdAt - b.createdAt).map((r) => r.userId))];
  },
});

async function release(ctx: MutationCtx, rows: Doc<"notifications">[]): Promise<void> {
  for (const r of rows) await ctx.db.patch(r._id, { dayEmailWaiting: undefined });
}

/** Where the account's mail goes now, or null when it gets none: deleted, unproved, or with these emails off. */
async function recipient(ctx: MutationCtx, userId: Id<"users">) {
  const user = await ctx.db.get(userId);
  if (!user?.email || user.deletedAt || !(await isEmailVerified(ctx, userId))) return null;
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .unique();
  if (!profile || !shouldSendEmail("status_change", "normal", buildUserNotificationPrefs(profile))) return null;
  return { to: user.email, profile };
}

/** One account's email for `today`, claimed and charged, or null when nothing goes. */
export const claim = internalMutation({
  args: { userId: v.id("users"), today: v.string() },
  returns: v.union(
    v.null(),
    v.object({ to: v.string(), rows: v.array(rowValidator), total: v.number(), notificationIds: v.array(v.id("notifications")) }),
  ),
  handler: async (ctx, { userId, today }) => {
    const waiting = await ctx.db
      .query("notifications")
      .withIndex("by_day_email", (q) => q.eq("dayEmailWaiting", true).eq("userId", userId))
      .take(CLAIM_MAX);
    if (waiting.length === 0) return null;
    const who = await recipient(ctx, userId);
    if (!who) {
      await release(ctx, waiting);
      return null;
    }
    if (who.profile.dayEmailSentOn === today) return null;

    const told: Id<"notifications">[] = [];
    const moves: { moved: string; at: number; change: DayChange; of: Doc<"cases"> }[] = [];
    for (const n of waiting) {
      const c = n.caseId ? await ctx.db.get(n.caseId) : null;
      if (!c || !n.dayEmail || c.deletedAt !== undefined || c.userId !== userId || c.isSample === true) continue;
      told.push(n._id);
      moves.push({ moved: `${c._id} ${n.dayEmail.changeType} ${n.dayEmail.caseNumber ?? ""}`, at: n.createdAt, change: n.dayEmail, of: c });
    }
    if (moves.length === 0) {
      await release(ctx, waiting);
      return null;
    }
    if (!(await checkAndRecordRateLimit(ctx, "all", BUDGETS.caseDay.key, windowFor("caseDay"))).allowed) {
      await noteRefusal(ctx, "caseDay");
      return null;
    }
    await release(ctx, waiting);
    await ctx.db.patch(who.profile._id, { dayEmailSentOn: today });
    const ordered = byDecisionThenNewest(lastMoves(moves).map((m) => ({ ...m, final: m.change.final })));
    return {
      to: who.to,
      rows: ordered.slice(0, CASE_DAY_ROWS_SHOWN).map((m) => caseDayRow(m.of, m.change, today)),
      total: ordered.length,
      notificationIds: told,
    };
  },
});

export const send = internalAction({
  args: {
    userId: v.id("users"),
    today: v.string(),
    to: v.string(),
    rows: v.array(rowValidator),
    total: v.number(),
    notificationIds: v.array(v.id("notifications")),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { html, text } = await htmlAndText(CaseDay({ rows: args.rows, total: args.total }));
    const mail = { from: FROM_EMAIL, to: [args.to], subject: caseDaySubject(args.total), html, text };
    const opts = { refs: args.notificationIds.map(notificationRef), idempotencyKey: `case-day/${args.userId}/${args.today}` };
    const { error } = await sendOrQueue(ctx, "notification:case day", getResend(), mail, opts);
    if (error) {
      log.error("The day's case email failed", { resourceId: args.userId, error: error.message });
      await recordError(ctx, "action", "caseDayEmail.send", new Error(`Email failed: ${error.message}`), { userId: args.userId });
      return null;
    }
    for (const notificationId of args.notificationIds) await ctx.runMutation(internal.notifications.markEmailSent, { notificationId });
    return null;
  },
});

/** Daily (convex/crons.ts), twice in UTC so one of the two is 9 PM Eastern whatever the season. */
export const run = internalAction({
  args: {},
  returns: v.object({ sent: v.number() }),
  handler: async (ctx): Promise<{ sent: number }> => {
    if (easternHour() !== SEND_HOUR) return { sent: 0 };
    const today = easternDay();
    let sent = 0;
    for (const userId of await ctx.runQuery(internal.caseDayEmail.waitingAccounts, {})) {
      try {
        const mail: { to: string; rows: ReturnType<typeof caseDayRow>[]; total: number; notificationIds: Id<"notifications">[] } | null =
          await ctx.runMutation(internal.caseDayEmail.claim, { userId, today });
        if (!mail) continue;
        await ctx.scheduler.runAfter(sent * STAGGER_MS, internal.caseDayEmail.send, { userId, today, ...mail });
        sent += 1;
      } catch (error) {
        await recordError(ctx, "cron", "caseDayEmail.run", error, { userId });
      }
    }
    log.info("Daily case emails", { today, sent });
    return { sent };
  },
});
