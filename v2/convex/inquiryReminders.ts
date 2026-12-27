/**
 * The inquiry reminder: one email on the first day USCIS takes a question about a pending step of a case
 * (lib/inquiryReminder.ts says which day that is), written once per step. The words are src/emails/InquiryReminder.tsx.
 *
 * Who gets it, checked when it's claimed, in one transaction per account:
 * - the account that keeps the case (a person waiting, or the attorney or HR person managing it), with a proved
 *   address, not deleted or suspended, with email and deadline reminders on; an I-140's follows its own switch in
 *   Settings, and a work permit's or travel document's follows theirs;
 * - an account that accepted the policy naming this use (lib/policyConsent.ts SAVED_FACTS_VERSION);
 * - live cases only: never the sample, a closed case, a deleted one or a duplicate;
 * - one email an account a day, naming every step that reached its day that morning;
 * - once per step: `cases.inquiryReminders` keeps, for each, the receipt date and whether it's waiting or told, set in
 *   the transaction that schedules the send. A step first seen past its day is marked told with no email.
 * - only while INQUIRY_REMINDER_EMAIL is "on" (its Privacy Policy line goes live first).
 *
 * Daily (convex/crons.ts), in the morning Eastern. Its pool (BUDGETS.inquiryReminder, the ledger in
 * convex/caseAlerts.ts) is charged before the send is scheduled; a spent pool stops the run with nothing marked, so
 * the next day's run sends the rest.
 *
 * @module convex/inquiryReminders
 */
import { v } from "convex/values";
import { htmlAndText } from "./lib/emailRender";

import type { UscisPosted } from "../src/lib/uscisPosted";
import { InquiryReminder } from "../src/emails/InquiryReminder";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { isEmailVerified } from "./lib/auth";
import { caseInSentence } from "./lib/caseLabel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import {
  inquiryNews,
  inquiryReminderSubject,
  inquiryReminderSwitch,
  inquiryWhat,
  sameMarks,
  type InquiryItem,
} from "./lib/inquiryReminder";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { NOTIFICATION_SETTINGS_PATH } from "./lib/mailKinds";
import { buildUserNotificationPrefs, shouldSendEmail } from "./lib/notificationHelpers";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { allowsUse } from "./lib/savedFactUses";
import { replyGreetingName } from "./lib/replyName";
import { isUserSuspended } from "./lib/suspension";
import { easternDay } from "./lib/time";
import { inquiryPostingOf, inquiryPostingValidator, readUscisPosted, type InquiryPosting } from "./lib/uscisPosting";

const log = createLogger("inquiryReminders");

/** Live cases one page reads, and the pages one run may read: far above every case there is. */
const PAGE_SIZE = 500;
const PAGES_PER_RUN = 200;
/** Cases one account's claim reads. */
const CASES_PER_ACCOUNT = 1000;
/** Gap between scheduled sends, under Resend's two a second. */
const STAGGER_MS = 1000;

/** The reminder's switch: on only once its Privacy Policy line is live. */
export function inquiryRemindersOn(): boolean {
  return process.env.INQUIRY_REMINDER_EMAIL === "on";
}

/** A posting cut to the inquiry rule's rows, in the shape the rule reads. */
const asPosted = (p: InquiryPosting) => p as unknown as UscisPosted;
const isLive = (c: Doc<"cases">) => c.deletedAt === undefined && c.isSample !== true && c.caseStatus !== "closed" && !c.duplicateOf;
const newsOf = (c: Doc<"cases">, posting: InquiryPosting, today: string) =>
  inquiryNews(c as unknown as Record<string, unknown>, c.inquiryReminders, asPosted(posting), today);

/** One page of live cases: the accounts holding one whose marks today would change. */
export const accountsPage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()), posting: inquiryPostingValidator, today: v.string() },
  returns: v.object({ userIds: v.array(v.id("users")), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { cursor, posting, today }) => {
    const page = await ctx.db
      .query("cases")
      .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined))
      .paginate({ numItems: PAGE_SIZE, cursor });
    const changed = page.page.filter((c) => isLive(c) && !sameMarks(c.inquiryReminders, newsOf(c, posting, today).marks));
    return { userIds: [...new Set(changed.map((c) => c.userId))], continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/** Claim one account's email for `today` (Eastern): every rule above, the pool charged, the cases marked, the send scheduled. */
export const claimFor = internalMutation({
  args: { userId: v.id("users"), posting: inquiryPostingValidator, today: v.string(), delayMs: v.number() },
  returns: v.union(v.literal("scheduled"), v.literal("marked"), v.literal("refused"), v.literal("waiting")),
  handler: async (ctx, { userId, posting, today, delayMs }) => {
    // Its receipt dates aren't used this way, not even to keep a mark, until the account allows it (lib/savedFactUses.ts).
    const user = await ctx.db.get(userId);
    if (!allowsUse(user, "inquiry")) return "waiting";
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(CASES_PER_ACCOUNT);
    const judged = cases.filter(isLive).map((c) => ({ c, ...newsOf(c, posting, today) }));
    const changed = judged.filter((j) => !sameMarks(j.c.inquiryReminders, j.marks));
    const mark = async () => {
      for (const j of changed) await ctx.db.patch(j.c._id, { inquiryReminders: j.marks });
    };

    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const reachable =
      !!user?.email && user.deletedAt === undefined && !!profile && profile.deletedAt === undefined && !isUserSuspended(profile);
    const prefs = profile ? buildUserNotificationPrefs(profile) : null;
    const side = profile ? sideOf(profile) : "waiting";
    const items: InquiryItem[] =
      reachable && prefs && shouldSendEmail("deadline_reminder", "normal", prefs)
        ? judged.flatMap((j) =>
            j.reached
              .filter((r) => {
                const key = inquiryReminderSwitch(r.step);
                return key === null || prefs[key] !== false;
              })
              .map((r) => ({
                what: inquiryWhat(side, caseInSentence(j.c, ""), r),
                published: r.published,
                href: `/cases/${String(j.c._id)}`,
              })),
          )
        : [];
    if (items.length === 0 || !(await isEmailVerified(ctx, userId))) {
      await mark();
      return "marked";
    }
    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.inquiryReminder.key, windowFor("inquiryReminder"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "inquiryReminder");
      return "refused";
    }
    await mark();
    await ctx.scheduler.runAfter(delayMs, internal.inquiryReminders.send, {
      to: user!.email!,
      content: { name: replyGreetingName(profile!.fullName || user!.name, user!.email!), items },
    });
    return "scheduled";
  },
});

/** Daily (convex/crons.ts): every account with a step whose mark today changes, each claimed in its own transaction. */
export const runInquiryReminders = internalAction({
  args: {},
  returns: v.object({ scheduled: v.number(), marked: v.number(), refused: v.number(), waiting: v.number() }),
  handler: async (ctx) => {
    const out = { scheduled: 0, marked: 0, refused: 0, waiting: 0 };
    // Off until its Privacy Policy line is live (a line ships with its feature, never after it): INQUIRY_REMINDER_EMAIL=on.
    if (!inquiryRemindersOn()) return out;
    // Without USCIS's posting no step can be judged. A failed read throws, so the run shows as failed, never as "none".
    const posting = inquiryPostingOf(await readUscisPosted());
    if (!posting) throw new Error("USCIS's posted times are missing or unreadable, so no step was checked");
    const today = easternDay();
    const accounts = new Set<Id<"users">>();
    let cursor: string | null = null;
    for (let pages = 0; pages < PAGES_PER_RUN; pages++) {
      const page: { userIds: Id<"users">[]; continueCursor: string; isDone: boolean } = await ctx.runQuery(
        internal.inquiryReminders.accountsPage,
        { cursor, posting, today },
      );
      for (const id of page.userIds) accounts.add(id);
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    for (const userId of accounts) {
      if (out.refused > 0) break;
      try {
        const r: "scheduled" | "marked" | "refused" | "waiting" = await ctx.runMutation(internal.inquiryReminders.claimFor, {
          userId,
          posting,
          today,
          delayMs: out.scheduled * STAGGER_MS,
        });
        out[r] += 1;
      } catch (error) {
        await recordError(ctx, "cron", "inquiryReminders.runInquiryReminders", error, { extra: String(userId) });
      }
    }
    log.info("Inquiry reminders done", { today, ...out });
    return out;
  },
});

/** Render and send one claimed email. The cases were marked when it was claimed, so a failure is recorded, not retried. */
export const send = internalAction({
  args: {
    to: v.string(),
    content: v.object({
      name: v.string(),
      items: v.array(v.object({ what: v.string(), published: v.union(v.string(), v.null()), href: v.string() })),
    }),
  },
  returns: v.null(),
  handler: async (ctx, { to, content }) => {
    const active = await ctx.runQuery(internal.notifications.isUserActiveByEmail, { email: to });
    if (!active) {
      log.info("Skipping an inquiry reminder: the account is gone or unproved");
      return null;
    }
    const baseUrl = process.env.APP_URL || SITE_URL;
    const { html, text } = await htmlAndText(InquiryReminder({ content, baseUrl, settingsUrl: `${baseUrl}${NOTIFICATION_SETTINGS_PATH}` }));
    const { error } = await sendOrQueue(ctx, "inquiry-reminder", getResend(), {
      from: FROM_EMAIL,
      to: [to],
      subject: inquiryReminderSubject(content),
      html,
      text,
    });
    if (error) {
      log.error("An inquiry reminder failed", { error: error.message });
      await recordError(ctx, "action", "inquiryReminders.send", new Error(error.message));
    }
    return null;
  },
});
