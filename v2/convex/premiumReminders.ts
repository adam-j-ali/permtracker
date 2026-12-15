/**
 * Premium processing reminders (approved Dec 14 2026): an email on the day USCIS must act on a premium I-140, and one
 * when that day passed with no decision or evidence request on the case, so the premium fee is owed back. The rules are
 * convex/lib/premiumReminder.ts, over the site's one premium clock (perm/calculators/premiumClock.ts); the words are
 * src/emails/PremiumReminder.tsx.
 *
 * Who gets it, checked when it's claimed, in one transaction:
 * - the account that keeps the case (a person waiting, or the attorney or HR person managing it), with a proved
 *   address, not deleted or suspended;
 * - with email on, deadline reminders on, and the I-140's deadline switch on in Settings;
 * - a live case with premium processing on an I-140, not the onboarding sample, not closed;
 * - one per case per event: `cases.premiumRemindersSent` names the period's last day each was sent for, set in the
 *   transaction that schedules the send, so a second run never mails it twice and a new period after an answer to a
 *   request for evidence is reminded again;
 * - only while PREMIUM_REMINDER_EMAIL is "on" (its Privacy Policy line goes live first).
 *
 * Daily (convex/crons.ts), in the morning Eastern. Its pool (BUDGETS.premiumReminder, the ledger in
 * convex/caseAlerts.ts) is charged before the send is scheduled; a spent pool stops the run, and a refund still owed is
 * sent by the next day's.
 *
 * @module convex/premiumReminders
 */
import { v, type Infer } from "convex/values";
import { render } from "react-email";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { isEmailVerified } from "./lib/auth";
import { caseInSentence } from "./lib/caseLabel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { NOTIFICATION_SETTINGS_PATH } from "./lib/mailKinds";
import { buildUserNotificationPrefs, shouldSendEmail } from "./lib/notificationHelpers";
import {
  petitionWords,
  premiumReminderFor,
  premiumReminderSubject,
  uscisShowsNoAction,
  type PremiumReminderContent,
} from "./lib/premiumReminder";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { replyGreetingName } from "./lib/replyName";
import { isUserSuspended } from "./lib/suspension";
import { easternDay } from "./lib/time";
import { watchableReceipt } from "./lib/uscisWatch";
import { PremiumReminder } from "../src/emails/PremiumReminder";

const log = createLogger("premiumReminders");

/** Live cases one page reads, and the pages one run may read: far above every case there is. */
const PAGE_SIZE = 500;
const PAGES_PER_RUN = 200;

/** Gap between scheduled sends, under Resend's two a second. */
const STAGGER_MS = 1000;

/** The reminders' switch: on only once their Privacy Policy line is live. */
export function premiumRemindersOn(): boolean {
  return process.env.PREMIUM_REMINDER_EMAIL === "on";
}

const contentValidator = v.object({
  kind: v.union(v.literal("due"), v.literal("owed")),
  deadline: v.string(),
  days: v.number(),
  from: v.union(v.literal("i907"), v.literal("receipt"), v.literal("filing"), v.literal("answer")),
  name: v.string(),
  petition: v.string(),
  href: v.string(),
  readOn: v.optional(v.string()),
});

// The validator and the words' type are one shape: a field added to either fails the typecheck here.
type Exact = PremiumReminderContent extends Infer<typeof contentValidator>
  ? Infer<typeof contentValidator> extends PremiumReminderContent
    ? true
    : never
  : never;
const _exact: Exact = true;
void _exact;

/**
 * One page of live cases, with the ones on it that hold premium processing. The claim reads the clock and every rule;
 * this only narrows the cases to the few it could be about.
 */
export const premiumCasePage = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({ ids: v.array(v.id("cases")), continueCursor: v.string(), isDone: v.boolean() }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query("cases")
      .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined))
      .paginate({ numItems: PAGE_SIZE, cursor });
    const ids = page.page
      .filter((c) => c.i140PremiumProcessing === true && c.isSample !== true && c.caseStatus !== "closed")
      .map((c) => c._id);
    return { ids, continueCursor: page.continueCursor, isDone: page.isDone };
  },
});

/**
 * Claim one case's reminder for `today` (Eastern): every rule above, the words, the pool charged, the case marked and
 * the send scheduled, all in one transaction.
 */
export const claimFor = internalMutation({
  args: { caseId: v.id("cases"), today: v.string(), delayMs: v.number() },
  returns: v.union(v.literal("scheduled"), v.literal("skipped"), v.literal("refused")),
  handler: async (ctx, { caseId, today, delayMs }) => {
    const c = await ctx.db.get(caseId);
    if (!c || c.deletedAt !== undefined || c.isSample === true || c.caseStatus === "closed") return "skipped";
    const event = premiumReminderFor(c, today);
    if (!event || c.premiumRemindersSent?.[event.kind] === event.deadline) return "skipped";
    // "Owed" says USCIS missed its day, which the case's own dates can't show: only USCIS's page, read after it.
    let readOn: string | undefined;
    if (event.kind === "owed") {
      const receipt = watchableReceipt(c.i140ReceiptNumber ?? "");
      const row = receipt
        ? await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", receipt)).first()
        : null;
      const reads =
        row?.status !== undefined && row.group !== undefined && row.checkedAt !== undefined && row.notFound !== true
          ? [{ status: row.status, group: row.group, checkedAt: row.checkedAt }]
          : [];
      const read = uscisShowsNoAction(reads, event.deadline);
      if (!read) return "skipped";
      readOn = easternDay(read.checkedAt);
    }

    const user = await ctx.db.get(c.userId);
    if (!user?.email || user.deletedAt !== undefined) return "skipped";
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", c.userId))
      .first();
    if (!profile || profile.deletedAt !== undefined || isUserSuspended(profile)) return "skipped";
    const prefs = buildUserNotificationPrefs(profile);
    // A deadline reminder by email, under the I-140's switch (Settings, Notifications).
    if (!shouldSendEmail("deadline_reminder", "normal", prefs) || prefs.emailDeadlineReminderI140 === false) return "skipped";
    if (!(await isEmailVerified(ctx, c.userId))) return "skipped";

    const content: PremiumReminderContent = {
      ...event,
      name: replyGreetingName(profile.fullName || user.name, user.email),
      petition: petitionWords(sideOf(profile), caseInSentence(c, "")),
      href: `/cases/${String(c._id)}`,
      ...(readOn ? { readOn } : {}),
    };
    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.premiumReminder.key, windowFor("premiumReminder"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "premiumReminder");
      return "refused";
    }
    await ctx.db.patch(c._id, { premiumRemindersSent: { ...c.premiumRemindersSent, [event.kind]: event.deadline } });
    await ctx.scheduler.runAfter(delayMs, internal.premiumReminders.send, { to: user.email, content });
    return "scheduled";
  },
});

/** Daily (convex/crons.ts): every live premium case, each claimed in its own transaction. */
export const runPremiumReminders = internalAction({
  args: {},
  returns: v.object({ scheduled: v.number(), skipped: v.number(), refused: v.number() }),
  handler: async (ctx) => {
    const out = { scheduled: 0, skipped: 0, refused: 0 };
    // Off until its Privacy Policy line is live (a line ships with its feature, never after it): PREMIUM_REMINDER_EMAIL=on.
    if (!premiumRemindersOn()) {
      log.info("Premium reminders off", {});
      return out;
    }
    const today = easternDay();
    let cursor: string | null = null;
    for (let pages = 0; pages < PAGES_PER_RUN && out.refused === 0; pages++) {
      const page: { ids: Id<"cases">[]; continueCursor: string; isDone: boolean } = await ctx.runQuery(
        internal.premiumReminders.premiumCasePage,
        { cursor },
      );
      for (const caseId of page.ids) {
        if (out.refused > 0) break;
        try {
          const r: "scheduled" | "skipped" | "refused" = await ctx.runMutation(internal.premiumReminders.claimFor, {
            caseId,
            today,
            delayMs: out.scheduled * STAGGER_MS,
          });
          out[r] += 1;
        } catch (error) {
          out.skipped += 1;
          await recordError(ctx, "cron", "premiumReminders.runPremiumReminders", error, { extra: String(caseId) });
        }
      }
      if (page.isDone) break;
      cursor = page.continueCursor;
    }
    log.info("Premium reminders done", { today, ...out });
    return out;
  },
});

/** Render and send one claimed reminder. The case was marked when it was claimed, so a failure is recorded, not retried. */
export const send = internalAction({
  args: { to: v.string(), content: contentValidator },
  returns: v.null(),
  handler: async (ctx, { to, content }) => {
    const active = await ctx.runQuery(internal.notifications.isUserActiveByEmail, { email: to });
    if (!active) {
      log.info("Skipping a premium reminder: the account is gone or unproved");
      return null;
    }
    const baseUrl = process.env.APP_URL || SITE_URL;
    const html = await render(PremiumReminder({ content, baseUrl, settingsUrl: `${baseUrl}${NOTIFICATION_SETTINGS_PATH}` }));
    const { error } = await sendOrQueue(ctx, "premium-reminder", getResend(), {
      from: FROM_EMAIL,
      to: [to],
      subject: premiumReminderSubject(content),
      html,
    });
    if (error) {
      log.error("A premium reminder failed", { error: error.message });
      await recordError(ctx, "action", "premiumReminders.send", new Error(error.message));
    }
    return null;
  },
});
