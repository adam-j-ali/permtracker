/**
 * Consolidated daily deadline digest cron.
 *
 * Replaces the old one-email-per-deadline blast (which let a single attorney's
 * many cases blow Resend's daily cap in one run). It creates the per-(case,
 * deadline) in-app notifications EXACTLY as before, but consolidates the EMAILS
 * into ONE digest per user.
 *
 * The trigger/dedup logic is unchanged — it calls the existing
 * `scheduledJobs.getCasesNeedingReminders` query. This lives in its own file to
 * avoid expanding scheduledJobs.ts, which is large and full of un-indexed
 * full-table `.filter` scans (see CONCERNS.md) we don't want to risk touching.
 *
 * ONE EMAIL ON A MONDAY. The weekly summary goes an hour after this run, so on a Monday the reminders of someone who
 * takes it go inside it, first (`sendWeeklyDigestEmail`). Their own email is still scheduled here, for after the
 * summary's turn, and the summary cancels it only once it's sent: a summary that's skipped, fails or is switched off
 * in between leaves the reminders to go on their own. The in-app notifications and pushes never wait.
 *
 * Wired from crons.ts ("deadline-reminders").
 *
 * @module
 */

import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { DeadlineReminder } from "./scheduledJobs";
import type { Id } from "./_generated/dataModel";
import { loggers } from "./lib/logging";
import { assertBlocklistConfigured } from "./lib/emailBlocklist";
import { recordError } from "./lib/errorRecording";
import {
  generateNotificationTitle,
  generateNotificationMessage,
  calculatePriority,
  reminderNotificationType,
  shouldSendEmail,
  urgentDays,
  shouldSendPush,
} from "./lib/notificationHelpers";
import { groupRemindersByUser, type DigestReminderInput } from "./lib/reminderDigest";
import { productUpdatesOff } from "./lib/productUpdates";
import { CASE_NOTICE_WORDS, isCaseNoticeType } from "./lib/caseNoticeWords";
import { interviewsAgainOf, type InterviewsAgain } from "./lib/caseNotices";
import { savedFactUseOpen } from "./lib/savedFactUses";
import { hasEarlyReminder } from "./lib/perm/deadlines/personalDocDeadlines";
import { isNvcDayType, nvcDayNoticeOpen, nvcReadingsOf, nvcStepOfType, type NvcNoticeReading } from "./lib/nvcDayNotice";
import { one } from "./lib/publicMirror";
import { VISA_LOOK_REMINDER_TYPE } from "./lib/visaLooks";
import { copiesByCase } from "./lib/reminderRecipients";
import { caseInSentence, givenNameOf } from "./lib/caseLabel";
import { lowerFirst } from "./lib/format";
import { titleForCase } from "./lib/caseNameInTitles";
import { savingEmail } from "./lib/emailAllowance";
import { MS_PER_HOUR, MS_PER_MINUTE, easternDay } from "./lib/time";
import type { DeadlineDigestItem } from "./lib/reminderDigest";
import { accountFirstName } from "./lib/replyName";

const log = loggers.scheduler;

/** Current time as HH:MM in a given IANA timezone (for quiet-hours checks). */
function getCurrentTimeInTimezone(timezone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: timezone,
    }).format(new Date());
  } catch {
    const now = new Date();
    return `${now.getUTCHours().toString().padStart(2, "0")}:${now.getUTCMinutes().toString().padStart(2, "0")}`;
  }
}

/** The hour, UTC, the weekly summary goes on Mondays (convex/crons.ts "weekly-digest"). */
const SUMMARY_HOUR_UTC = 15;
/** How long a Monday's own reminder email waits: past the summary's turn, an hour after this run. */
export const MONDAY_HOLD_MS = 2 * MS_PER_HOUR;

/** Whether the weekly summary is still to come today. While email is scarce it goes only some weeks, so nothing waits for it. */
export function summaryComesToday(now: Date): boolean {
  return now.getUTCDay() === 1 && now.getUTCHours() < SUMMARY_HOUR_UTC && !savingEmail();
}

/** Keep which scheduled email holds this Monday's reminders, for the summary to find. */
export const holdMondayReminders = internalMutation({
  args: { userId: v.id("users"), job: v.id("_scheduled_functions") },
  returns: v.null(),
  handler: async (ctx, { userId, job }) => {
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    if (profile) await ctx.db.patch(profile._id, { mondayRemindersJob: job });
    return null;
  },
});

/** The reminders a held email carries, or none once it has gone, been cancelled or been cleared away. */
export const heldReminders = internalQuery({
  args: { job: v.id("_scheduled_functions") },
  handler: async (ctx, { job }): Promise<DeadlineDigestItem[]> => {
    const held = await ctx.db.system.get(job);
    if (held?.state.kind !== "pending") return [];
    return (held.args[0] as { items?: DeadlineDigestItem[] } | undefined)?.items ?? [];
  },
});

/** The summary carried them: the held email doesn't go. */
export const dropHeldReminders = internalMutation({
  args: { job: v.id("_scheduled_functions") },
  returns: v.null(),
  handler: async (ctx, { job }) => {
    const held = await ctx.db.system.get(job);
    if (held?.state.kind === "pending") await ctx.scheduler.cancel(job);
    return null;
  },
});

/** Resolve first names for a set of users, for the digest greeting. */
export const getDisplayNames = internalQuery({
  args: { userIds: v.array(v.id("users")) },
  handler: async (ctx, args) => {
    const out: Record<string, string> = {};
    for (const userId of args.userIds) {
      const user = await ctx.db.get(userId);
      const profile = await ctx.db.query("userProfiles").withIndex("by_user_id", (q) => q.eq("userId", userId)).first();
      out[userId] = accountFirstName(profile, user) ?? "there";
    }
    return out;
  },
});

/** How long after a failed read the day's reminders are tried again. */
const RETRY_AFTER_MS = 30 * MS_PER_MINUTE;

/**
 * Daily: create per-deadline in-app notifications and send ONE consolidated
 * digest email per user. Trigger + dedup come from getCasesNeedingReminders;
 * this only reshapes the email output from per-deadline to per-user.
 *
 * `since`, by hand after a stretch of failed runs: its first day, whose missed reminders go too (lib/missedReminders.ts).
 */
export const runDeadlineReminders = internalAction({
  args: { retry: v.optional(v.literal(true)), since: v.optional(v.string()) },
  handler: async (ctx, { retry, since }): Promise<{ processed: number; emailsScheduled: number }> => {
    // Config health check. The email blocklist is a permanent suppression list
    // sourced from the BLOCKED_EMAILS env var; if that var goes missing the
    // list silently empties and previously blocked people start receiving mail
    // again. This is the largest scheduled send in the system, so it is the
    // right place to notice. Reported, never fatal: an inert blocklist must not
    // stop the digest, or a config typo becomes a mail outage.
    try {
      assertBlocklistConfigured();
    } catch (error) {
      await recordError(ctx, "cron", "deadlineDigest.blocklistConfig", error);
    }

    // State's weekly NVC dates. Unread, every other reminder still goes, and tomorrow's run tells what this one couldn't.
    let nvc: NvcNoticeReading[] | undefined;
    if (nvcDayNoticeOpen()) {
      try {
        nvc = nvcReadingsOf((await one("SELECT json FROM perm_docs WHERE key = 'nvc_timeframes'"))?.json);
        if (nvc.length === 0) throw new Error("no NVC readings stored");
      } catch (error) {
        await recordError(ctx, "cron", "deadlineDigest.nvcReadings", error);
      }
    }

    // The consulates people report interviews at again: the same, unread or old.
    let again: InterviewsAgain | undefined;
    if (savedFactUseOpen("interviewsAgain")) {
      try {
        const stored = (await one("SELECT body FROM reported_summary WHERE key = 'since-pause'"))?.body;
        again = interviewsAgainOf(typeof stored === "string" ? stored : null, easternDay());
      } catch (error) {
        await recordError(ctx, "cron", "deadlineDigest.interviewsAgain", error);
      }
    }

    // A hundred cases a read, so the run holds however many there are.
    const reminders: DeadlineReminder[] = [];
    try {
      for (const made of await ctx.runQuery(internal.scheduledJobs.reminderReads)) {
        reminders.push(...(await ctx.runQuery(internal.scheduledJobs.getCasesNeedingReminders, { made, ...(nvc ? { nvc } : {}), ...(again ? { again } : {}), ...(since ? { since } : {}) })));
      }
    } catch (error) {
      // Convex never runs an action twice by itself, and a reminder is due on its one day, so a failed read is tried
      // again in half an hour, once. A run skips what an earlier one sent (existingKeys).
      if (!retry) await ctx.scheduler.runAfter(RETRY_AFTER_MS, internal.deadlineDigest.runDeadlineReminders, { retry: true, ...(since ? { since } : {}) });
      throw error;
    }

    let processed = 0;
    const emailWorthy: Array<{
      userId: Id<"users">;
      to: string;
      caseId: Id<"cases">;
      employerName: string;
      beneficiaryIdentifier: string;
      roadName?: string;
      deadlineType: string;
      requestForm?: string;
      requestNotice?: string;
      journalAd?: boolean;
      ownWords?: boolean;
      early?: boolean;
      todo?: string;
      deadlineDate: string;
      daysUntil: number;
    }> = [];

    // The nudge to look at a visa status again, NVC's news and the news about a person's own case (lib/caseNotices.ts)
    // aren't deadlines: an address with product updates off never gets one.
    const productOff = new Map<string, boolean>();
    for (const reminder of reminders) {
      const nvcNews = isNvcDayType(reminder.deadlineType) ? reminder.deadlineType : null;
      const caseNews = isCaseNoticeType(reminder.deadlineType) && CASE_NOTICE_WORDS[reminder.deadlineType].isNews;
      if (nvcNews || caseNews || reminder.deadlineType === VISA_LOOK_REMINDER_TYPE) {
        const to = reminder.userEmail;
        if (!productOff.has(to)) productOff.set(to, await productUpdatesOff(to));
        if (productOff.get(to)) continue;
      }
      // Its one telling is taken before anything goes out, so a second run never tells it again.
      if (nvcNews && !(await ctx.runMutation(internal.nvcDayNotices.claim, { caseId: reminder.caseId, step: nvcStepOfType(nvcNews) }))) continue;
      const noticeKey = reminder.noticeKey;
      if (noticeKey && !(await ctx.runMutation(internal.caseNotices.claim, { caseId: reminder.caseId, key: noticeKey, today: reminder.deadlineDate }))) continue;
      if (
        reminder.early &&
        !(hasEarlyReminder(reminder.deadlineType) && (await ctx.runMutation(internal.caseNotices.claimEarlyReminder, { caseId: reminder.caseId, type: reminder.deadlineType, date: reminder.deadlineDate })))
      ) continue;
      const notificationType = reminderNotificationType(reminder.deadlineType);

      // The account's own case and its family's are said by whose they are ("your spouse's case"), a client's by its person and employer.
      const caseLabel = reminder.whose ? `${lowerFirst(reminder.whose)} case` : caseInSentence(reminder, "your case");
      const plainTitle = generateNotificationTitle(notificationType, {
        deadlineType: reminder.deadlineType,
        requestForm: reminder.requestForm,
        requestNotice: reminder.requestNotice,
        journalAd: reminder.journalAd,
        ownWords: reminder.ownWords,
        todo: reminder.todo,
        daysUntilDeadline: reminder.daysUntilDeadline,
        caseLabel,
      });
      const title = titleForCase(plainTitle, reminder);
      const message = generateNotificationMessage(notificationType, {
        deadlineType: reminder.deadlineType,
        requestForm: reminder.requestForm,
        requestNotice: reminder.requestNotice,
        journalAd: reminder.journalAd,
        ownWords: reminder.ownWords,
        todo: reminder.todo,
        early: reminder.early,
        whose: reminder.whose,
        daysUntilDeadline: reminder.daysUntilDeadline,
        caseLabel,
        deadlineDate: reminder.deadlineDate,
        employerName: reminder.employerName,
        beneficiaryIdentifier: reminder.beneficiaryIdentifier,
      });
      const priority = nvcNews || noticeKey ? "normal" : calculatePriority(reminder.daysUntilDeadline, notificationType, urgentDays(reminder.userPrefs));

      // In-app notification stays per (case, deadline) — only the email consolidates.
      await ctx.runMutation(internal.notifications.createNotification, {
        userId: reminder.userId,
        caseId: reminder.caseId,
        type: notificationType,
        title,
        message,
        priority,
        deadlineDate: reminder.deadlineDate,
        deadlineType: reminder.deadlineType,
        daysUntilDeadline: Number(reminder.daysUntilDeadline),
      });
      processed++;

      const sendEmail = shouldSendEmail(notificationType, priority, reminder.userPrefs, reminder.deadlineType);

      if (sendEmail) {
        emailWorthy.push({
          userId: reminder.userId,
          to: reminder.userEmail,
          caseId: reminder.caseId,
          employerName: reminder.employerName,
          beneficiaryIdentifier: reminder.beneficiaryIdentifier,
          ...givenNameOf(reminder),
          deadlineType: reminder.deadlineType,
          requestForm: reminder.requestForm,
          requestNotice: reminder.requestNotice,
          journalAd: reminder.journalAd,
          ownWords: reminder.ownWords,
          early: reminder.early,
          todo: reminder.todo,
          deadlineDate: reminder.deadlineDate,
          daysUntil: reminder.daysUntilDeadline,
        });
      }

      // A push per reminder, by the push switch and quiet hours alone: email off with push on still pushes.
      const currentTime = getCurrentTimeInTimezone(reminder.userPrefs.timezone);
      if (shouldSendPush(priority, reminder.userPrefs, currentTime)) {
        await ctx.scheduler.runAfter(0, internal.pushNotifications.sendPushNotification, {
          userId: reminder.userId,
          title,
          body: message,
          url: `/cases/${reminder.caseId}`,
          tag: ["deadline", reminder.caseId, reminder.deadlineType, reminder.requestForm, reminder.requestNotice].filter(Boolean).join("-"),
        });
      }
    }

    // Consolidate: ONE digest email per user.
    let emailsScheduled = 0;
    let emailIndex = 0;
    if (emailWorthy.length > 0) {
      const uniqueUserIds = [...new Set(emailWorthy.map((e) => e.userId))] as Id<"users">[];
      const names = await ctx.runQuery(internal.deadlineDigest.getDisplayNames, {
        userIds: uniqueUserIds,
      });

      const inputs: DigestReminderInput[] = emailWorthy.map((e) => ({
        userId: e.userId,
        to: e.to,
        userName: names[e.userId] ?? "there",
        caseId: e.caseId,
        employerName: e.employerName,
        beneficiaryIdentifier: e.beneficiaryIdentifier,
        ...givenNameOf(e),
        deadlineType: e.deadlineType,
        requestForm: e.requestForm,
        requestNotice: e.requestNotice,
        journalAd: e.journalAd,
        ownWords: e.ownWords,
        early: e.early,
        todo: e.todo,
        deadlineDate: e.deadlineDate,
        daysUntil: e.daysUntil,
      }));

      const digests = groupRemindersByUser(inputs);
      const takesSummary = summaryComesToday(new Date())
        ? new Set((await ctx.runQuery(internal.scheduledJobs.getUsersForWeeklyDigest)).map((u) => u.userId))
        : new Set<Id<"users">>();
      for (const digest of digests) {
        const held = takesSummary.has(digest.userId);
        // Stagger one digest per user, ~1/sec, to stay under Resend's rate limit.
        const job = await ctx.scheduler.runAfter(
          (held ? MONDAY_HOLD_MS : 0) + emailIndex * 1000,
          internal.notificationActions.sendDeadlineDigestEmail,
          { to: digest.to, userName: digest.userName, items: digest.items }
        );
        // A hold that can't be kept costs a second email, never a reminder.
        if (held) {
          await ctx.runMutation(internal.deadlineDigest.holdMondayReminders, { userId: digest.userId, job }).catch((error: unknown) =>
            recordError(ctx, "cron", "deadlineDigest.holdMondayReminders", error),
          );
        }
        emailIndex++;
        emailsScheduled++;
      }
    }

    // The second person a case's owner added (convex/reminderRecipients.ts): that case's reminders due today that the
    // owner's own email switches allow (the master switch, "Deadline reminders" and each kind's switch), so turning
    // the owner's reminder email off turns theirs off too. One email a case, staggered after the owners' own.
    let copiesScheduled = 0;
    const copies = copiesByCase(
      reminders.map((r) => ({
        caseId: r.caseId,
        deadlineType: r.deadlineType,
        requestForm: r.requestForm,
        requestNotice: r.requestNotice,
        ownFiling: r.ownFiling,
        journalAd: r.journalAd,
        deadlineDate: r.deadlineDate,
        daysUntilDeadline: r.daysUntilDeadline,
        userPrefs: r.userPrefs,
      })),
    );
    if (copies.size > 0) {
      const targets = await ctx.runQuery(internal.reminderRecipients.copyTargets, {
        caseIds: [...copies.keys()] as Id<"cases">[],
      });
      for (const target of targets) {
        const items = copies.get(target.caseId);
        if (!items || items.length === 0) continue;
        await ctx.scheduler.runAfter(emailIndex * 1000, internal.reminderRecipients.sendCopy, {
          recipientId: target.recipientId,
          items,
        });
        emailIndex++;
        copiesScheduled++;
      }
    }

    log.info("Deadline reminders processed", { processed, emailsScheduled, copiesScheduled });
    return { processed, emailsScheduled };
  },
});
