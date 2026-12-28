/**
 * Notification Email Actions
 *
 * Actions for sending notification emails via Resend.
 * Each action renders a React Email template to HTML and sends via Resend,
 * then marks the notification as emailed on success.
 *
 * INTERNAL ACTIONS (server-side only):
 * - sendStatusChangeEmail: Send status change email
 * - sendSuggestedDatesEmail: Tell a firm its client suggested dates for a shared case
 * - sendClientAskEmail: Tell a client their firm asked for something on a shared case
 * - sendAutoClosureEmail: Send auto-closure notification email
 * - sendAdminNotificationEmail: Send admin notification (non-throwing)
 *
 * PUBLIC ACTIONS (exposed to client):
 * - sendTestEmail: Send a test email to verify configuration
 *
 * Environment variables required:
 * - AUTH_RESEND_KEY: Resend API key
 *
 * @module
 */

import { sendOwnerMail } from "./lib/ownerMail";
import { openIdentity } from "./lib/accountLock";
import { isSentNow } from "./lib/alertRoutes";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { loggers } from "./lib/logging";
import { getResend, FROM_EMAIL, sendOrQueue } from "./lib/email";
import { notificationRef } from "./lib/notificationHelpers";
import { recordError } from "./lib/errorRecording";
import { htmlAndText } from "./lib/emailRender";
import { roadTrackValidator } from "./lib/roadTrack";

const log = loggers.email;
import { StatusChange } from "../src/emails/StatusChange";
import { SuggestedDates, suggestedDatesSubject } from "../src/emails/SuggestedDates";
import { ClientAsk, CLIENT_ASK_SUBJECT } from "../src/emails/ClientAsk";
import { longDate } from "./lib/months";
import { AutoClosure } from "../src/emails/AutoClosure";
import { WeeklyDigest } from "../src/emails/WeeklyDigest";
import { DeadlineDigest } from "../src/emails/DeadlineDigest";
import { ReengagementNudge } from "../src/emails/ReengagementNudge";
import { digestSubject, type DigestContent, type DigestRoad } from "./lib/digestHelpers";
import type { DigestData } from "./lib/newsletterCompose";
import { foldValidator } from "./lib/newsletterValidators";
import type { DeadlineDigestItem } from "./lib/reminderDigest";
import { weeklyUnsubscribeUrl } from "./lib/prefsLink";
import { extractUserIdFromAction } from "./lib/auth";
import { rateLimiter } from "./rateLimitConfig";
import { SITE_URL } from "./lib/links";
import { caseInSentence } from "./lib/caseLabel";
import { NOTIFICATION_SETTINGS_PATH } from "./lib/mailKinds";
import { digestItemWords } from "./lib/deadlineDigestWords";
import { stepsForEmail, forSavedCase, nextStepsFor, type NextSteps } from "./lib/alertNextSteps";
import { isProgramApproval, programOf } from "../src/lib/flagCaseNumber";

// App URL for generating links (falls back to production URL)
function getAppUrl(): string {
  return process.env.APP_URL || SITE_URL;
}

/** One-click unsubscribe URL for an email (weekly digest / nudge), or undefined if unconfigured. */
async function buildUnsubscribeUrl(email: string): Promise<string | undefined> {
  return weeklyUnsubscribeUrl(email, process.env.UNSUBSCRIBE_SECRET);
}

/** RFC 8058 List-Unsubscribe headers for the one-click URL (spread into the send; {} if none). */
function unsubscribeHeaders(url: string | undefined) {
  return url
    ? {
        headers: {
          "List-Unsubscribe": `<${url}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        },
      }
    : {};
}

/**
 * Build common URLs used in notification emails.
 */
function buildEmailUrls(caseId?: string): { appUrl: string; caseUrl?: string; settingsUrl: string } {
  const appUrl = getAppUrl();
  return {
    appUrl,
    caseUrl: caseId ? `${appUrl}/cases/${caseId}` : undefined,
    settingsUrl: `${appUrl}${NOTIFICATION_SETTINGS_PATH}`,
  };
}


/**
 * Send an email via Resend and optionally mark notification as sent.
 *
 * This helper centralizes the email sending pattern used across all notification types:
 * 1. Guard: verify notification still exists (user may have been deleted)
 * 2. Initialize Resend client
 * 3. Send the email
 * 4. Log errors if any
 * 5. Mark notification as emailed (if notificationId provided)
 *
 * @throws Error if email sending fails
 */
async function sendNotificationEmail(
  ctx: ActionCtx,
  params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    notificationId?: Id<"notifications">;
    logContext: string;
  }
): Promise<void> {
  // Guard: verify notification + user are valid for email (exists, active, verified)
  if (params.notificationId) {
    const isValid = await ctx.runQuery(internal.notifications.isNotificationValid, {
      notificationId: params.notificationId,
    });
    if (!isValid) {
      log.info(`Skipping ${params.logContext} email: notification or user invalid (deleted/unverified)`);
      return;
    }
  }

  const resend = getResend();
  const { error } = await sendOrQueue(
    ctx,
    `notification:${params.logContext}`,
    resend,
    { from: FROM_EMAIL, to: [params.to], subject: params.subject, html: params.html, text: params.text },
    // So a send waiting to be retried can be taken back with its note.
    params.notificationId ? { refs: [notificationRef(params.notificationId)] } : {},
  );

  if (error) {
    log.error(`Failed to send ${params.logContext} email`, { error: error.message });
    await recordError(ctx, "action", `notificationActions.${params.logContext}`, new Error(`Email failed: ${error.message}`));
    throw new Error(`Email failed: ${error.message}`);
  }

  if (params.notificationId) {
    await ctx.runMutation(internal.notifications.markEmailSent, {
      notificationId: params.notificationId,
    });
  }
}


// ============================================================================
// STATUS CHANGE EMAIL
// ============================================================================

/**
 * What comes next after DOL decided a saved case: the public case alert's steps (convex/lib/alertNextSteps.ts), the
 * bulletin alert pointed at the case's own Green card tab. No priority date is named: the step's sentence calls the
 * date DOL's record, and a saved case's filing date is the one its owner typed. The case page shows it.
 */
function decidedCaseNext(
  caseNumber: string,
  status: string,
  decision: { decidedOn: string },
  caseUrl: string,
): NextSteps | null {
  const program = programOf(caseNumber);
  const s = status.trim().toUpperCase();
  const isPerm = program === "perm";
  return forSavedCase(
    stepsForEmail(nextStepsFor({
      program,
      caseNumber,
      status: s,
      isFinal: true,
      approved: isProgramApproval(program, s),
      certifiedOn: isPerm && s === "CERTIFIED" ? decision.decidedOn : null,
      // A denial gets the rule alone: the day the watch saw it can follow the letter's date (convex/caseAlerts.ts).
      deniedOn: null,
    })),
    caseUrl,
  );
}

/**
 * Send a status change email.
 */
export const sendStatusChangeEmail = internalAction({
  args: {
    notificationId: v.id("notifications"),
    to: v.string(),
    beneficiaryName: v.string(),
    companyName: v.string(),
    // The name its owner gave the case (lib/caseLabel.ts): this goes to the owner alone.
    roadName: v.optional(v.string()),
    previousStatus: v.string(),
    newStatus: v.string(),
    changeType: v.union(v.literal("stage"), v.literal("progress")),
    changedAt: v.string(),
    caseId: v.string(),
    caseNumber: v.optional(v.string()),
    /**
     * Set only when `newStatus` is DOL's own final status for a saved case (convex/appCaseWatch.ts), with the day
     * DOL's record moved: the email then says what comes next.
     */
    dolDecision: v.optional(v.object({ decidedOn: v.string() })),
  },
  handler: async (ctx, args) => {
    const { caseUrl } = buildEmailUrls(args.caseId);
    const next = args.dolDecision && args.caseNumber ? decidedCaseNext(args.caseNumber, args.newStatus, args.dolDecision, caseUrl!) : null;

    const { html, text } = await htmlAndText(
      StatusChange({
        beneficiaryName: args.beneficiaryName,
        companyName: args.companyName,
        roadName: args.roadName,
        previousStatus: args.previousStatus,
        newStatus: args.newStatus,
        changeType: args.changeType,
        changedAt: args.changedAt,
        caseUrl: caseUrl!,
        caseNumber: args.caseNumber,
        next,
      })
    );

    const changeLabel = args.changeType === "stage" ? "stage" : "progress";
    const isNew = !args.previousStatus || args.previousStatus === "N/A";
    const who = caseInSentence({ beneficiaryIdentifier: args.beneficiaryName, employerName: args.companyName, roadName: args.roadName }, "Your case");
    const subject = isNew
      ? `New case: ${who}`
      : args.previousStatus === args.newStatus
        ? `${who}: USCIS updated it, with no new status`
      : `${who}: ${changeLabel} moved from ${args.previousStatus} to ${args.newStatus}`;

    await sendNotificationEmail(ctx, {
      to: args.to,
      subject,
      html,
      text,
      notificationId: args.notificationId,
      logContext: "status change",
    });
  },
});

/** A client's suggested dates, to the firm (convex/suggestedDates.ts, which says when there's nothing to send). */
export const sendSuggestedDatesEmail = internalAction({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.null(),
  handler: async (ctx, { linkId }): Promise<null> => {
    const mail = await ctx.runQuery(internal.suggestedDates.emailFor, { linkId });
    if (!mail) return null;
    const { caseUrl } = buildEmailUrls(mail.caseId);
    const { html, text } = await htmlAndText(SuggestedDates({ caseName: mail.caseName, dates: mail.dates, caseUrl: caseUrl! }));
    await sendNotificationEmail(ctx, {
      to: mail.to,
      subject: suggestedDatesSubject(mail.caseName, mail.dates.length),
      html,
      text,
      notificationId: mail.notificationId,
      logContext: "suggested dates",
    });
    return null;
  },
});

/** A firm's asks, to its client (convex/clientAsks.ts, which says when there's nothing to send). Never their words. */
export const sendClientAskEmail = internalAction({
  args: { linkId: v.id("clientCaseLinks") },
  returns: v.null(),
  handler: async (ctx, { linkId }): Promise<null> => {
    const mail = await ctx.runMutation(internal.clientAsks.claimEmail, { linkId });
    if (!mail) return null;
    const caseUrl = `${getAppUrl()}${mail.path}`;
    const { html, text } = await htmlAndText(ClientAsk({ days: mail.days.map((d) => longDate(d) ?? d), caseUrl }));
    await sendNotificationEmail(ctx, { to: mail.to, subject: CLIENT_ASK_SUBJECT, html, text, logContext: "client ask" });
    return null;
  },
});

// ============================================================================
// AUTO-CLOSURE EMAIL
// ============================================================================

/**
 * Send an auto-closure email.
 */
export const sendAutoClosureEmail = internalAction({
  args: {
    notificationId: v.id("notifications"),
    to: v.string(),
    beneficiaryName: v.string(),
    companyName: v.string(),
    roadName: v.optional(v.string()),
    violationType: v.string(),
    reason: v.string(),
    closedAt: v.string(),
    caseId: v.string(),
    caseNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { caseUrl } = buildEmailUrls(args.caseId);

    const { html, text } = await htmlAndText(
      AutoClosure({
        beneficiaryName: args.beneficiaryName,
        companyName: args.companyName,
        roadName: args.roadName,
        violationType: args.violationType,
        reason: args.reason,
        closedAt: args.closedAt,
        caseUrl: caseUrl!,
        caseNumber: args.caseNumber,
      })
    );

    const who = caseInSentence({ beneficiaryIdentifier: args.beneficiaryName, employerName: args.companyName, roadName: args.roadName }, "your case");
    const subject = `Case closed: ${who} (${args.violationType})`;

    await sendNotificationEmail(ctx, {
      to: args.to,
      subject,
      html,
      text,
      notificationId: args.notificationId,
      logContext: "auto-closure",
    });
  },
});

// ============================================================================
// ACCOUNT DELETION CONFIRMATION EMAIL
// ============================================================================

/**
 * Send an account deletion confirmation email.
 *
 * Handles both scheduled and immediate deletions via the `immediate` flag.
 * - Scheduled: shows deletionDate and cancel link
 * - Immediate: shows today's date and no cancel link
 *
 * @param to - Recipient email address
 * @param userName - User's display name or email
 * @param deletionDate - Human-readable deletion date (scheduled only)
 * @param immediate - Whether deletion is immediate (bypasses grace period)
 */
export const sendAccountDeletionEmail = internalAction({
  args: {
    to: v.string(),
    userName: v.string(),
    deletionDate: v.optional(v.string()),
    immediate: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const appUrl = getAppUrl();
    const isImmediate = args.immediate ?? false;
    const supportUrl = "mailto:support@permtracker.app";

    const { AccountDeletionConfirm } = await import(
      "../src/emails/AccountDeletionConfirm"
    );

    const { formatDateForNotification } = await import("./lib/formatDate");
    const deletionDate = isImmediate
      ? formatDateForNotification(Date.now(), true)
      : args.deletionDate!;

    const { html, text } = await htmlAndText(
      AccountDeletionConfirm({
        userName: args.userName,
        deletionDate,
        cancelUrl: `${appUrl}/settings`,
        supportUrl,
        ...(isImmediate ? { immediate: true } : {}),
      })
    );

    const subject = isImmediate
      ? "Your PERM Tracker account was deleted"
      : "Your PERM Tracker account is scheduled for deletion";

    const resend = getResend();
    const { error } = await sendOrQueue(ctx, "notification:sendAccountDeletionEmail", resend, {
      from: FROM_EMAIL,
      to: [args.to],
      subject,
      html,
      text,
    });

    if (error) {
      log.error('Failed to send account deletion email', { error: error.message, immediate: isImmediate });
      await recordError(ctx, "action", "notificationActions.sendAccountDeletionEmail", new Error(error.message), { extra: `to: ${args.to}` });
      throw new Error(`Email failed: ${error.message}`);
    }

    log.info('Account deletion email sent', { immediate: isImmediate });
  },
});


// ============================================================================
// WEEKLY DIGEST EMAIL
// ============================================================================

/**
 * Convex validator for DigestDeadline type.
 */
const digestDeadlineValidator = v.object({
  caseId: v.id("cases"),
  employerName: v.string(),
  beneficiaryIdentifier: v.string(),
  // The name its owner gave the case (lib/caseLabel.ts): these go to the owner alone.
  roadName: v.optional(v.string()),
  deadlineType: v.string(),
  deadlineDate: v.string(),
  daysUntil: v.number(),
  urgency: v.union(
    v.literal("overdue"),
    v.literal("urgent"),
    v.literal("upcoming"),
    v.literal("later")
  ),
  // The one plain line an I-94's or a visa stamp's reminder carries (notificationHelpers.ts deadlineReminderNote).
  note: v.optional(v.string()),
  // To the person waiting on the case, what the subject says and who does the step (perm/deadlines/ownCaseWords.ts).
  title: v.optional(v.string()),
  close: v.optional(v.string()),
  // The person's own to-do, not a legal deadline (lib/todos.ts).
  todo: v.optional(v.boolean()),
});

/**
 * Convex validator for DigestCaseUpdate type.
 */
const digestCaseUpdateValidator = v.object({
  caseId: v.id("cases"),
  employerName: v.string(),
  beneficiaryIdentifier: v.string(),
  // The name its owner gave the case (lib/caseLabel.ts): these go to the owner alone.
  roadName: v.optional(v.string()),
  caseStatus: v.string(),
  updatedAt: v.number(),
  changeDescription: v.string(),
});

/**
 * Convex validator for DigestStats type.
 */
const digestStatsValidator = v.object({
  totalActiveCases: v.number(),
  overdueCount: v.number(),
  urgentCount: v.number(),
  unreadNotificationCount: v.number(),
});

/**
 * Convex validator for DigestRoad type: one road on the waiting side's weekly email.
 */
const digestRoadValidator = v.object({
  title: v.string(),
  step: v.union(v.string(), v.null()),
  track: v.optional(roadTrackValidator),
  from: v.optional(v.string()),
  moves: v.array(v.string()),
  href: v.string(),
  employer: v.optional(v.array(v.string())),
  notes: v.optional(v.array(v.string())),
});

/**
 * Convex validator for DigestContent type.
 */
const digestContentValidator = v.object({
  userName: v.string(),
  userEmail: v.string(),
  weekStartDate: v.string(),
  weekEndDate: v.string(),
  stats: digestStatsValidator,
  overdueDeadlines: v.array(digestDeadlineValidator),
  next7DaysDeadlines: v.array(digestDeadlineValidator),
  next14DaysDeadlines: v.array(digestDeadlineValidator),
  recentCaseUpdates: v.array(digestCaseUpdateValidator),
  recentCaseUpdateTotal: v.optional(v.number()),
  isEmpty: v.boolean(),
  // No longer written (a quiet week says nothing about being quiet); optional so a summary scheduled before still runs.
  emptyMessage: v.optional(v.string()),
  roads: v.optional(v.array(digestRoadValidator)),
  shared: v.optional(v.array(digestRoadValidator)),
  asks: v.optional(v.array(v.object({ words: v.string(), day: v.string(), href: v.string(), from: v.string() }))),
  employers: v.optional(v.array(v.string())),
  nvc: v.optional(v.string()),
});

/**
 * Send a weekly digest email.
 *
 * @param to - Recipient email address
 * @param digestContent - Complete digest content built by digestHelpers
 */
export const sendWeeklyDigestEmail = internalAction({
  args: {
    to: v.string(),
    digestContent: digestContentValidator,
    /** This week's bulletin digest, folded in after the cases for someone who takes it (convex/newsletter.ts foldFor). */
    fold: v.optional(foldValidator),
    /** The email holding this Monday's reminders (convex/deadlineDigest.ts), carried here instead when it hasn't gone. */
    remindersJob: v.optional(v.id("_scheduled_functions")),
    /** Whose employers' week the content carries: their answer is read again before it goes (convex/employerWeek.ts). */
    employersFor: v.optional(v.id("users")),
    /** Whose shared cases the content carries: a link that has ended since leaves its case out (clientCaseLinks.sharedPagesOf). */
    sharedFor: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    // Guard: verify user still exists before sending digest
    const userActive = await ctx.runQuery(internal.notifications.isUserActiveByEmail, {
      email: args.to,
    });
    if (!userActive) {
      log.info('Skipping weekly digest email: user invalid (deleted/unverified)');
      return;
    }

    const appUrl = getAppUrl();
    const settingsUrl = `${appUrl}${NOTIFICATION_SETTINGS_PATH}`;

    // One-click unsubscribe (weekly digest only). Omitted if the secret isn't set.
    const unsubscribeUrl = await buildUnsubscribeUrl(args.to);

    // Cast to DigestContent type (validators ensure correct shape)
    const digestContent = { ...(args.digestContent as DigestContent) };

    // The employers' week goes only on the person's answer as it stands now; one that can't be read leaves it out.
    if (digestContent.employers) {
      const allowed = args.employersFor
        ? await ctx.runQuery(internal.employerWeek.allowed, { userId: args.employersFor }).catch(async (error: unknown) => {
            await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.employers", error);
            return false;
          })
        : false;
      if (!allowed) delete digestContent.employers;
    }

    // A shared case goes only while its link stands; one that can't be read leaves them out. With nothing else to say,
    // the email doesn't go.
    if (args.sharedFor) {
      const pages = await ctx.runQuery(internal.clientCaseLinks.sharedPagesOf, { userId: args.sharedFor }).catch(async (error: unknown) => {
        await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.shared", error);
        return [];
      });
      const still = new Set(pages);
      const kept = (list: DigestRoad[] | undefined) => (list ?? []).filter((r) => !r.from || still.has(r.href));
      const roads = kept(digestContent.roads);
      const shared = kept(digestContent.shared);
      // What a firm asks for is read again too: one ticked, taken back or ended since leaves the email.
      if (digestContent.asks) {
        const asks = await ctx.runQuery(internal.clientAsks.mondayLines, { userId: args.sharedFor }).catch(async (error: unknown) => {
          await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.asks", error);
          return [];
        });
        if (asks.length > 0) digestContent.asks = asks;
        else delete digestContent.asks;
      }
      if (roads.length + shared.length === 0 && !digestContent.asks && digestContent.stats.totalActiveCases === 0) return;
      if (roads.length > 0) digestContent.roads = roads;
      else delete digestContent.roads;
      if (shared.length > 0) digestContent.shared = shared;
      else delete digestContent.shared;
    }

    // The week's bulletin digest, while it's still the issue going out on Tuesday. An issue that can't be read, or
    // has gone already, leaves the summary as it was, and Tuesday's send still reaches this person.
    let week: DigestData | undefined;
    if (args.fold) {
      const issue = await ctx.runQuery(internal.newsletter.issueForWeek, { weekOf: args.fold.weekOf });
      if (issue && issue.status === "preview") {
        try {
          week = { ...(JSON.parse(issue.data) as DigestData), watchedCase: args.fold.watchedCase };
        } catch (error) {
          await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.fold", error, { extra: args.fold.weekOf });
        }
      }
    }

    // Today's reminders, unless their own email has gone. One that can't be read leaves them to that email.
    const reminders = args.remindersJob
      ? await ctx.runQuery(internal.deadlineDigest.heldReminders, { job: args.remindersJob }).catch(async (error: unknown) => {
          await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.reminders", error);
          return [];
        })
      : [];

    // Render React Email template to HTML
    const { html, text } = await htmlAndText(
      WeeklyDigest({
        digestContent,
        baseUrl: appUrl,
        settingsUrl,
        unsubscribeUrl,
        ...(week ? { week } : {}),
        ...(reminders.length > 0 ? { reminders } : {}),
      })
    );

    // The case manager's deadline summary, or the waiting side's journey (convex/lib/digestHelpers.ts).
    const subject = digestSubject(digestContent, reminders);

    const resend = getResend();
    const { error } = await sendOrQueue(ctx, "notification:sendWeeklyDigestEmail", resend, {
      from: FROM_EMAIL,
      to: [args.to],
      subject,
      html,
      text,
      ...unsubscribeHeaders(unsubscribeUrl),
    });

    if (error) {
      log.error('Failed to send weekly digest email', { error: error.message });
      await recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail", new Error(error.message), { extra: `to: ${args.to}` });
      throw new Error(`Email failed: ${error.message}`);
    }

    // Sent, or kept in the retry queue to go later: the reminders went with it, so their own email doesn't go.
    if (reminders.length > 0 && args.remindersJob) {
      await ctx.runMutation(internal.deadlineDigest.dropHeldReminders, { job: args.remindersJob }).catch((error: unknown) =>
        recordError(ctx, "action", "notificationActions.sendWeeklyDigestEmail.dropHeldReminders", error),
      );
    }

    // Either way this person has the week's issue too, so Tuesday skips them.
    if (week && args.fold) {
      await ctx.runMutation(internal.newsletter.markFolded, { email: args.to, weekOf: args.fold.weekOf });
    }

    log.info('Weekly digest email sent');
  },
});

/**
 * Send the "we've missed you" re-engagement nudge to an inactive user.
 * Verified-gated. The email warns that the weekly case summary will pause if they
 * stay away (the reengagement cron does the actual suppression).
 */
export const sendReengagementNudge = internalAction({
  args: { to: v.string(), userName: v.string(), activeCaseCount: v.number() },
  handler: async (ctx, args): Promise<void> => {
    const isActive = await ctx.runQuery(internal.notifications.isUserActiveByEmail, {
      email: args.to,
    });
    if (!isActive) {
      log.info("Skipping reengagement nudge (unverified/inactive account)");
      return;
    }

    const appUrl = getAppUrl();
    const unsubscribeUrl = await buildUnsubscribeUrl(args.to);

    const { html, text } = await htmlAndText(
      ReengagementNudge({ userName: args.userName, activeCaseCount: args.activeCaseCount, baseUrl: appUrl, unsubscribeUrl })
    );

    const resend = getResend();
    const { error } = await sendOrQueue(ctx, "notification:sendReengagementNudge", resend, {
      from: FROM_EMAIL,
      to: [args.to],
      subject: "We've missed you at PERM Tracker",
      html,
      text,
      ...unsubscribeHeaders(unsubscribeUrl),
    });

    if (error) {
      log.error("Failed to send reengagement nudge", { error: error.message });
      await recordError(ctx, "action", "notificationActions.sendReengagementNudge", new Error(error.message), { extra: `to: ${args.to}` });
      // Best-effort — don't throw; the cron still records the nudge as sent.
    } else {
      log.info("Reengagement nudge sent");
    }
  },
});


/**
 * Send a consolidated daily deadline digest — ONE email per user listing every
 * deadline that hit a reminder window today. This is the cap-fix replacement for
 * the old one-email-per-deadline blast. Verified-gated like the weekly digest.
 */
export const sendDeadlineDigestEmail = internalAction({
  args: {
    to: v.string(),
    userName: v.string(),
    items: v.array(digestDeadlineValidator),
  },
  handler: async (ctx, args) => {
    // Guard: only send to still-valid (non-deleted, verified) users.
    const userActive = await ctx.runQuery(internal.notifications.isUserActiveByEmail, {
      email: args.to,
    });
    if (!userActive) {
      log.info('Skipping deadline digest email: user invalid (deleted/unverified)');
      return;
    }

    if (args.items.length === 0) return;

    const appUrl = getAppUrl();
    const items = args.items as DeadlineDigestItem[];
    const { html, text } = await htmlAndText(
      DeadlineDigest({
        userName: args.userName,
        items,
        baseUrl: appUrl,
        settingsUrl: `${appUrl}${NOTIFICATION_SETTINGS_PATH}`,
      })
    );

    const { subject } = digestItemWords(items);

    const resend = getResend();
    const { error } = await sendOrQueue(ctx, "notification:sendDeadlineDigestEmail", resend, {
      from: FROM_EMAIL,
      to: [args.to],
      subject,
      html,
      text,
    });

    if (error) {
      log.error('Failed to send deadline digest email', { error: error.message });
      await recordError(ctx, "action", "notificationActions.sendDeadlineDigestEmail", new Error(error.message), { extra: `to: ${args.to}` });
      throw new Error(`Email failed: ${error.message}`);
    }

    log.info('Deadline digest email sent', { count: items.length });
  },
});

// ============================================================================
// TEST EMAIL
// ============================================================================

/**
 * Send a test email to verify email configuration.
 *
 * This action is exposed to the client (not internal) so users can
 * test their email notification setup from the settings page.
 *
 * @param email - Email address to send test to
 */
export const sendTestEmail = action({
  args: {
    email: v.string(),
  },
  handler: async (ctx, args) => {
    const identity = await openIdentity(ctx);
    if (!identity) throw new Error("Not authenticated");

    // Gate: only send to the caller's OWN verified email (no arbitrary recipients).
    const callerId = extractUserIdFromAction(identity.subject);
    const allowed = await ctx.runQuery(internal.notifications.isOwnVerifiedEmail, {
      userId: callerId,
      email: args.email,
    });
    if (!allowed) {
      throw new Error("Test email can only be sent to your own verified address.");
    }
    // A few a day per account: each one spends the allowance case alerts use.
    await rateLimiter.limit(ctx, "testEmail", { key: callerId, throws: true });
    await rateLimiter.limit(ctx, "testEmailDaily", { key: callerId, throws: true });

    const appUrl = getAppUrl();
    const settingsUrl = `${appUrl}${NOTIFICATION_SETTINGS_PATH}`;

    // Render branded test email template
    const { TestEmail } = await import("../src/emails/TestEmail");
    const { html, text } = await htmlAndText(TestEmail({ settingsUrl }));

    const resend = getResend();
    const { error } = await sendOrQueue(ctx, "notification:sendTestEmail", resend, {
      from: FROM_EMAIL,
      to: [args.email],
      subject: "PERM Tracker: your test email arrived",
      html,
      text,
    }, { priority: "public", noQueue: true });

    if (error) {
      log.error('Failed to send test email', { error: error.message });
      await recordError(ctx, "action", "notificationActions.sendTestEmail", new Error(error.message), { extra: `to: ${args.email}` });
      throw new Error(`Email failed: ${error.message}`);
    }

    return { success: true };
  },
});

// ============================================================================
// ADMIN NOTIFICATION EMAIL
// ============================================================================

/**
 * Send an admin notification email (e.g., new user signup, case created).
 *
 * Uses the branded AdminEmail template and sends to the admin email address.
 *
 * INTENTIONALLY non-throwing: admin notifications must never block user
 * operations (signup, case creation). Errors are logged but swallowed so
 * the calling action can continue normally.
 *
 * `route` names the alert's kind in the routing list (scripts/data/alert_routes.json); every caller passes one
 * (scripts/test_alert_routes.py holds them to it). A kind the list leaves to the morning report or the admin page
 * isn't emailed. Optional in the validator only so a send scheduled before a deploy still runs; one without a route
 * is sent.
 */
export const sendAdminNotificationEmail = internalAction({
  args: {
    subject: v.string(),
    body: v.string(),
    to: v.optional(v.string()),
    recipientName: v.optional(v.string()),
    route: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.route && !isSentNow(args.route)) {
      log.info("Admin notification left to the routing list's channel", { route: args.route });
      return;
    }
    const { getSecurityAlertEmail } = await import("./lib/admin");
    const { AdminEmail } = await import("../src/emails/AdminEmail");

    // Critical alerts (security/abuse, system errors, signup spikes) go to the
    // direct security inbox (SECURITY_ALERT_EMAIL) so they arrive even if the
    // permtracker.app domain or the ADMIN_EMAIL account is down. Falls back to
    // ADMIN_EMAIL. An explicit args.to still overrides.
    const toEmail = args.to || getSecurityAlertEmail();
    if (!toEmail) {
      log.error("No recipient email for admin notification (SECURITY_ALERT_EMAIL/ADMIN_EMAIL not configured)");
      return;
    }
    const name = args.recipientName || "Admin";

    const { html, text } = await htmlAndText(
      AdminEmail({
        recipientName: name,
        subject: args.subject,
        body: args.body,
        kind: "notice",
      })
    );

    // The owner's own address goes through the free mail Worker, Resend as
    // the fallback (convex/lib/ownerMail.ts).
    const { error } = await sendOwnerMail(ctx, "notification:sendAdminNotificationEmail", getResend(), {
      to: toEmail,
      subject: args.subject,
      html,
      text,
    });

    if (error) {
      log.error("Failed to send admin notification email", {
        error: error.message,
      });
      await recordError(ctx, "action", "notificationActions.sendAdminNotificationEmail", new Error(error.message), { extra: `subject: ${args.subject}` });
      return;
    }

    log.info("Admin notification email sent");
  },
});
