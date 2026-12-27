/**
 * The check-in note: about every 60 days, one short note to each active account, waiting and case managers alike,
 * written around its own cases and asking what's working and what the person would change. A reply goes to the support
 * inbox, where a person reads it and answers through `supportEmail:replyToEmail`. The rules are convex/lib/checkIn.ts;
 * the words and the card are the day-7 note's (convex/lib/daySeven.ts and src/emails/DaySevenCheckIn.tsx, with
 * `occasion: "checkIn"`).
 *
 * Who gets it, checked when it's claimed, in one transaction:
 * - an account with a proved address, not deleted or suspended, with email on in Settings (the master switch);
 * - 60 days or more past its last check-in, its day-7 note and its seventh day (`checkInDueAt`);
 * - active: signed in, or a case alert (a `status_change` notification), within the last 60 days;
 * - not in a week the Monday summary carried news for it (`userProfiles.mondayNewsWeekOf`, set by the summary's run):
 *   it waits for the next week;
 * - not while the one catch-up note is still owed to it (`catchUpOwed`, convex/daySevenEmail.ts): an older waiting
 *   account gets that note first, and its check-in comes 60 days after it;
 * - only while CHECK_IN_EMAIL is "on" (its Privacy Policy line goes live first).
 * When it's sent, an address that turned product updates off gets nothing: the Privacy Policy files the note among
 * them, as it does the day-7 note.
 *
 * Tuesday to Thursday (convex/crons.ts), at most CHECK_IN_PER_DAY a day, a few minutes apart. Its pool (BUDGETS.checkIn,
 * the ledger in convex/caseAlerts.ts) is charged before the send is scheduled, and `lastCheckInAt` is set in the same
 * transaction, so a second run never mails it twice. A spent pool stops the run; the rest wait for the next day.
 *
 * @module convex/checkInEmail
 */
import { v } from "convex/values";
import { dolLinesValidator, readDolLines } from "./lib/dolCheck";
import { finalActionValidator, readFinalActionJson } from "./lib/road/finalActionRead";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { catchUpOwed, contentValidator, noteContentFor } from "./daySevenEmail";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { isEmailVerified } from "./lib/auth";
import {
  ACTIVE_WITHIN_DAYS,
  CHECK_IN_PER_DAY,
  checkInDueAt,
  isCheckInDay,
  mondayCarriedNews,
  mondayOf,
  signedInRecently,
} from "./lib/checkIn";
import { daySevenSubject } from "./lib/daySeven";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { NOTIFICATION_SETTINGS_PATH } from "./lib/mailKinds";
import { productUpdatesOff } from "./lib/productUpdates";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { isUserSuspended } from "./lib/suspension";
import { easternDay, MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";
import { htmlAndText } from "./lib/emailRender";
import { DaySevenCheckIn } from "../src/emails/DaySevenCheckIn";

const log = createLogger("checkInEmail");

/** Where a reply lands: stored and forwarded to a person, and answered through `supportEmail:replyToEmail`. */
const REPLY_TO = "support@permtracker.app";

/** Profiles one page reads, and the pages one run may read: far above every account there is. */
const PAGE_SIZE = 200;
const PAGES_PER_RUN = 100;

/** Notifications read, newest first, to find a case alert: an account's last 60 days hold far fewer that matter. */
const ALERTS_READ = 50;

/** Gap between scheduled sends: a day's notes spread over about two hours, so replies come in at a reading pace. */
const STAGGER_MS = 3 * MS_PER_MINUTE;

/** The check-in's switch: on only once its Privacy Policy line is live. */
export function checkInOn(): boolean {
  return process.env.CHECK_IN_EMAIL === "on";
}

/** Whether a case alert (DOL or USCIS moving one of the account's cases) reached the account since `since`. */
async function alertedSince(ctx: QueryCtx, userId: Id<"users">, since: number): Promise<boolean> {
  let read = 0;
  for await (const n of ctx.db
    .query("notifications")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .order("desc")) {
    if (n._creationTime < since || ++read > ALERTS_READ) return false;
    if (n.type === "status_change") return true;
  }
  return false;
}

/** Signed in, or a case alert, within the active window ending at `now`. */
async function isActive(ctx: QueryCtx, profile: Parameters<typeof signedInRecently>[0] & { userId: Id<"users"> }, now: number): Promise<boolean> {
  return signedInRecently(profile, now) || (await alertedSince(ctx, profile.userId, now - ACTIVE_WITHIN_DAYS * MS_PER_DAY));
}

const pageValidator = v.object({ ids: v.array(v.id("users")), continueCursor: v.string(), isDone: v.boolean() });

/**
 * One page of profiles, with the accounts on it that look owed a note by the cheap rules. The claim checks every rule
 * again, the address and the cases included. The profile's own creation time stands in for the account's here: it's
 * never earlier, so a page never offers an account the claim would turn down for being too new.
 */
export const candidatePage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), now: v.number(), today: v.string() },
  returns: pageValidator,
  handler: async (ctx, { cursor, now, today }) => {
    const page = await ctx.db.query("userProfiles").paginate({ numItems: PAGE_SIZE, cursor });
    const ids: Id<"users">[] = [];
    for (const p of page.page) {
      if (p.deletedAt !== undefined || p.emailNotificationsEnabled !== true) continue;
      if (mondayCarriedNews(p, today) || checkInDueAt(p, p._creationTime) > now) continue;
      if (catchUpOwed(p._creationTime, p, today)) continue;
      if (!(await isActive(ctx, p, now))) continue;
      ids.push(p.userId);
    }
    return { ids, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/**
 * Claim one account's note: every rule above, the words from its own cases, the pool charged, the account marked and
 * the send scheduled, all in one transaction.
 */
export const claimFor = internalMutation({
  args: { userId: v.id("users"), today: v.string(), delayMs: v.number(), finalAction: v.optional(finalActionValidator), dolLines: v.optional(dolLinesValidator) },
  returns: v.union(v.literal("scheduled"), v.literal("skipped"), v.literal("refused")),
  handler: async (ctx, { userId, today, delayMs, finalAction, dolLines }) => {
    if (!isCheckInDay(today)) return "skipped";
    const user = await ctx.db.get(userId);
    if (!user?.email || user.deletedAt !== undefined) return "skipped";
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    if (!profile || profile.deletedAt !== undefined) return "skipped";
    if (profile.emailNotificationsEnabled !== true || isUserSuspended(profile)) return "skipped";
    const now = Date.now();
    if (mondayCarriedNews(profile, today) || checkInDueAt(profile, user._creationTime) > now) return "skipped";
    if (catchUpOwed(user._creationTime, profile, today)) return "skipped";
    if (!(await isActive(ctx, profile, now))) return "skipped";
    if (!(await isEmailVerified(ctx, userId))) return "skipped";

    const content = await noteContentFor(ctx, user, user.email, profile, today, finalAction ?? null, dolLines ?? null);
    if (!content) return "skipped";

    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.checkIn.key, windowFor("checkIn"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "checkIn");
      return "refused";
    }
    await ctx.db.patch(profile._id, { lastCheckInAt: now });
    await ctx.scheduler.runAfter(delayMs, internal.checkInEmail.send, { to: user.email, content });
    return "scheduled";
  },
});

/**
 * The Monday summary carried news for this account (a case changed, or a deadline passed, that week: weekHadChange in
 * convex/lib/digestHelpers.ts), so this week's check-in waits for the next. Written by the summary's run.
 */
export const markMondayNews = internalMutation({
  args: { userId: v.id("users"), today: v.string() },
  returns: v.null(),
  handler: async (ctx, { userId, today }) => {
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    if (profile) await ctx.db.patch(profile._id, { mondayNewsWeekOf: mondayOf(today) });
    return null;
  },
});

/** Tuesday to Thursday (convex/crons.ts): the day's notes, each claimed in its own transaction. */
export const runCheckIns = internalAction({
  args: {},
  returns: v.object({ scheduled: v.number(), skipped: v.number(), refused: v.number() }),
  handler: async (ctx) => {
    const out = { scheduled: 0, skipped: 0, refused: 0 };
    // Off until its Privacy Policy line is live (a line ships with its feature, never after it): CHECK_IN_EMAIL=on.
    if (!checkInOn()) {
      log.info("Check-in off", {});
      return out;
    }
    const today = easternDay();
    if (!isCheckInDay(today)) return out;
    const now = Date.now();
    const finalAction = (await readFinalActionJson()) ?? undefined;
    const dolLines = await readDolLines(today);
    let cursor: string | null = null;
    for (let pages = 0; pages < PAGES_PER_RUN; pages++) {
      const page: { ids: Id<"users">[]; continueCursor: string; isDone: boolean } = await ctx.runQuery(
        internal.checkInEmail.candidatePage,
        { cursor, now, today },
      );
      for (const userId of page.ids) {
        if (out.scheduled >= CHECK_IN_PER_DAY || out.refused > 0) break;
        try {
          const r: "scheduled" | "skipped" | "refused" = await ctx.runMutation(internal.checkInEmail.claimFor, {
            userId,
            today,
            delayMs: out.scheduled * STAGGER_MS,
            finalAction,
            dolLines,
          });
          out[r] += 1;
        } catch (error) {
          out.skipped += 1;
          await recordError(ctx, "cron", "checkInEmail.runCheckIns", error, { userId });
        }
      }
      if (page.isDone || out.scheduled >= CHECK_IN_PER_DAY || out.refused > 0) break;
      cursor = page.continueCursor;
    }
    log.info("Check-in done", { today, ...out });
    return out;
  },
});

/** Render and send one claimed note. The account was marked when it was claimed, so a failure is recorded, not retried. */
export const send = internalAction({
  args: { to: v.string(), content: contentValidator },
  returns: v.null(),
  handler: async (ctx, { to, content }) => {
    const active = await ctx.runQuery(internal.notifications.isUserActiveByEmail, { email: to });
    if (!active) {
      log.info("Skipping the check-in: the account is gone or unproved");
      return null;
    }
    // The Privacy Policy files this note among product updates, so an address that turned them off never gets it.
    if (await productUpdatesOff(to)) {
      log.info("Skipping the check-in: product updates are off for this address");
      return null;
    }
    const baseUrl = process.env.APP_URL || SITE_URL;
    const { html, text } = await htmlAndText(
      DaySevenCheckIn({ content, occasion: "checkIn", baseUrl, settingsUrl: `${baseUrl}${NOTIFICATION_SETTINGS_PATH}` }),
    );
    const { error } = await sendOrQueue(ctx, "check-in", getResend(), {
      from: FROM_EMAIL,
      to: [to],
      replyTo: REPLY_TO,
      subject: daySevenSubject(content, "checkIn"),
      html,
      text,
    });
    if (error) {
      log.error("The check-in failed", { error: error.message });
      await recordError(ctx, "action", "checkInEmail.send", new Error(error.message));
    }
    return null;
  },
});
