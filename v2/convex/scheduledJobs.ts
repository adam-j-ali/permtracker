/**
 * Scheduled Jobs for Notification System
 *
 * Internal actions and queries called by crons.ts for automated notification tasks.
 * These functions are NOT exposed to the client API.
 *
 * JOBS:
 * - cleanupOldNotifications: Hourly cleanup of read notifications older than 90 days
 * - sendWeeklyDigest: Weekly case summary for opted-in users
 *
 * QUERIES:
 * - getCasesNeedingReminders: Find cases with upcoming deadlines that need notifications
 * - getUsersForWeeklyDigest: Find users who want weekly digest emails
 *
 * All functions use `internal` prefix for security - never exposed to clients.
 *
 * @see crons.ts for scheduling configuration
 * @see notificationActions.ts for email sending actions
 * @see lib/notificationHelpers.ts for helper functions
 * @module
 */

import { TODO_TYPE, todosByDay } from "./lib/todos";
import { petitionFormOf } from "./lib/perm/greenCard";
import { isOwnFilingRequest } from "./lib/perm/rfeForms";
import { DEFAULT_REMINDER_DAYS } from "./lib/userDefaults";
import { internalAction, internalQuery, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import type { Infer } from "convex/values";
import { internal } from "./_generated/api";
import type { Id, Doc } from "./_generated/dataModel";
import { loggers } from "./lib/logging";
import { recordError } from "./lib/errorRecording";
import { getVerifiedUserIds, isEmailVerified } from "./lib/auth";

const log = loggers.scheduler;
import {
  formatDeadlineType,
  shouldSendEmail,
  buildUserNotificationPrefs,
  type DeadlineNotificationType,
  type UserNotificationPrefs,
  UNREAD_COUNT_CAP,
} from "./lib/notificationHelpers";
import { extractReminderDeadlines } from "./lib/perm/deadlines";
import { earlyReminderDue, hasEarlyReminder } from "./lib/perm/deadlines/personalDocDeadlines";
import {
  getTodayForDeadline,
  getTodayInTimezone,
  DEFAULT_USER_TIMEZONE,
} from "./lib/perm/deadlines/timezones";
import { HEARING_DATES_OPEN, HEARING_REMINDER_TYPE, hearingRemindersDue } from "./lib/courtHearings";
import type { DeadlineType } from "./lib/perm/deadlines";
import {
  buildDigestContent,
  summaryWorthSending,
  weekHadChange,
  type DigestContent,
  type DigestRoad,
  type RawDeadlineData,
  type RawCaseUpdateData,
} from "./lib/digestHelpers";
import { estimateMovedLine, estimateMovedOpen, type EmailedEstimate } from "./lib/emailedEstimate";
import { dolLinesValidator, readDolLines } from "./lib/dolCheck";
import { digestRoadRowsOf, employerWeekLines, roadDecisionLine, roadDecisionWindow, sharedRoadRowsOf, withDecisionLine, type DigestRoadRow, type WeekNotice } from "./lib/digestRoads";
import { clientCaseView, sharedCasePath, sharedDatesOpen } from "./lib/clientCaseLinks";
import { casesSharedIn } from "./lib/clientCaseLinkStore";
import { one, placeholders, rows } from "./lib/publicMirror";
import { inquiryPostingOf, inquiryPostingValidator, readUscisPosted } from "./lib/uscisPosting";
import { finalActionValidator, readFinalActionJson } from "./lib/road/finalActionRead";
import { withFinalAction } from "./lib/road/visaFinalAction";
import { employerMoves, parseEmployerStagesDoc, type EmployerMove } from "../src/lib/employerStages";
import type { UscisPosted } from "../src/lib/uscisPosted";
import { buildStepFigures } from "../src/lib/caseStepFigures";
import type { StepFiguresPayload } from "../src/lib/caseStepEstimates";
import { countryRun, firstQuarterEnd, n400CountsOf, N400_COUNTS_SELECT } from "../src/lib/n400Counts";
import { parseUscisMonthly } from "../src/lib/uscisMonthly";
import { stepFiguresRequestOf, type StepFiguresRequest } from "../src/lib/stepFiguresRequest";
import { parseSummary, reportedSummaryKey, type PlaceSummary, type ReportedSummary } from "../src/lib/reportedSummary";
import type { SampleMonthsDoc } from "./lib/sampleMonths";
import { sideOf } from "./lib/audience";
import { savingEmail } from "./lib/emailAllowance";
import { purgeAllUserData } from "./lib/deletion";
import { DEFAULT_NOTIFICATION_PREFS } from "./lib/userDefaults";
import {
  checkDeadlineViolations,
  generateClosureTitle,
  generateClosureMessage,
  mapCaseToEnforcementData,
  VIOLATION_TO_DEADLINE_TYPE,
} from "./lib/deadlineEnforcementHelpers";
import { MS_PER_DAY, daysBetween, easternDay, emailStamp } from "./lib/time";
import { shownProgress } from "./lib/perm/statusCalculation";
import { countLiveCases } from "./lib/liveCases";
import { employersWeek, employerWeekOpen } from "./lib/employerWeek";
import { caseTitle, givenNameOf, whoseWord } from "./lib/caseLabel";
import { isOwnCaseMarked } from "./lib/caseWhose";
import { titleForCase } from "./lib/caseNameInTitles";
import { ASYLUM_INTERVIEW_REMINDER_TYPE, asylumInterviewReminderDue } from "./lib/asylumInterview";
import { isUserSuspended } from "./lib/suspension";
import { reminderMissed } from "./lib/missedReminders";
import { nvcNewlyReached } from "../src/lib/nvcOwnDay";
import { NVC_DAY_TYPES, nvcDayNoticeOpen, nvcReadingValidator, nvcReadingsOf, nvcWeekLine } from "./lib/nvcDayNotice";
import { caseNoticesDue, interviewsAgainValidator, noticeUsesFor, type NoticeUses } from "./lib/caseNotices";
import { VISA_LOOK_REMINDER_TYPE, lookAgainDue, visaStatusOpen } from "./lib/visaLooks";
import { asylumFeeReminder, asylumFeeRemindersFor } from "./lib/asylumFee";
import { savedFactUseFor } from "./lib/savedFactUses";
import { SHOWN_NOTICE } from "./lib/policyNoticeMark";
import { roadDaysDue, roadDaysFor } from "./lib/roadDays";
import { personalDocDatesOpen, withPersonalDocDatesWhileOpen } from "./lib/personalDocDates";
import { emailedDeadlineSwitches, whileSwitchesOpen, type EmailedDeadlineSwitches } from "./lib/switchedDeadlines";
import { accountFirstName } from "./lib/replyName";
import { parseJsonObject } from "./lib/readValues";

/** Read notifications deleted per cleanup run; the hourly run takes the rest next time. */
const NOTIFICATION_CLEANUP_BATCH = 1000;
/** Accounts past their grace period purged per run. */
const DELETION_BATCH = 100;

// ============================================================================
// TYPES
// ============================================================================

/**
 * A reminder that needs to be created for a deadline.
 */
export interface DeadlineReminder {
  userId: Id<"users">;
  caseId: Id<"cases">;
  deadlineType: DeadlineNotificationType;
  /** The form a request for evidence is on, when it isn't the petition's (lib/perm/rfeForms.ts). */
  requestForm?: string;
  /** It's a notice of intent to deny or revoke instead (lib/perm/rfeForms.ts). */
  requestNotice?: string;
  /** The request is on a filing of the person's own (lib/perm/rfeForms.ts isOwnFilingRequest). */
  ownFiling?: boolean;
  /** The ad's name where it isn't the usual Sunday ad's (perm/recruitment/adChoices.ts). */
  adName?: string;
  /** It goes to the person waiting on the case, in their own words (perm/deadlines/ownCaseWords.ts). */
  ownWords?: boolean;
  /** Whose case it is, on the account's own or its family's, unless its owner named it (lib/caseLabel.ts whoseWord). */
  whose?: string;
  deadlineDate: string; // ISO date string
  daysUntilDeadline: number;
  /** What a notice about the person's own case is kept as told by (lib/caseNotices.ts). */
  noticeKey?: string;
  /** A passport's or an I-94's one earlier reminder (perm/deadlines/personalDocDeadlines.ts earlyReminderDue). */
  early?: boolean;
  /** A to-do's own words (deadlineType "todo", lib/todos.ts). */
  todo?: string;
  employerName: string;
  beneficiaryIdentifier: string;
  /** The name its owner gave the case: the owner's own mail and notifications alone (lib/caseLabel.ts). */
  roadName?: string;
  userEmail: string;
  userPrefs: UserNotificationPrefs;
}

/**
 * Get default notification preferences from the canonical factory.
 */
function getDefaultPrefs(): UserNotificationPrefs {
  return { ...DEFAULT_NOTIFICATION_PREFS };
}

// buildUserPrefs removed — use buildUserNotificationPrefs from notificationHelpers

/**
 * Calculate days until a deadline using timezone-aware "today" resolution.
 *
 * @param deadlineDate - ISO date string (YYYY-MM-DD)
 * @param deadlineType - The deadline type (determines timezone rule)
 * @param userTimezone - User's IANA timezone
 * @returns Number of days until the deadline (negative = overdue)
 */
function daysUntilDeadline(
  deadlineDate: string,
  deadlineType: DeadlineType,
  userTimezone: string
): number {
  return daysBetween(getTodayForDeadline(deadlineType, userTimezone), deadlineDate);
}

// ============================================================================
// QUERIES
// ============================================================================

/** The notification types the daily reminder run writes: a row of any of them means that reminder went. */
const REMINDER_NOTIFICATION_TYPES: ReadonlySet<string> = new Set(["deadline_reminder", "rfi_alert", "rfe_alert"]);

/** Live cases one read of getCasesNeedingReminders takes: Convex stops a query after a second of our own code. */
const CASES_A_READ = 100;

/** Cases by when they were made: after one moment, up to and including another. */
const madeValidator = v.object({ after: v.number(), until: v.number() });

/** The reads that cover every live case between them, in the order the cases were made. */
export const reminderReads = internalQuery({
  args: {},
  returns: v.array(madeValidator),
  handler: async (ctx) => {
    const made: number[] = [];
    for await (const c of ctx.db.query("cases").withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined))) made.push(c._creationTime);
    const reads: Infer<typeof madeValidator>[] = [];
    for (let i = 0; i < made.length; i += CASES_A_READ) {
      reads.push({ after: made[i - 1] ?? 0, until: made[i + CASES_A_READ - 1] ?? Number.MAX_SAFE_INTEGER });
    }
    return reads;
  },
});

/**
 * Get all cases with upcoming deadlines that need reminder notifications.
 *
 * Checks the following deadline types:
 * - PWD expiration (pwdExpirationDate)
 * - Filing window closes (filingWindowCloses)
 * - I-140 filing deadline (180 days from ETA 9089 certification)
 * - RFI response due dates (rfiEntries[].responseDueDate)
 * - RFE response due dates (rfeEntries[].responseDueDate)
 *
 * Deduplication: Excludes deadlines that already have a notification for the
 * same (caseId, deadlineType, deadlineDate, daysUntilDeadline); a notification
 * stored without a deadline day counts for every day.
 *
 * Every read goes through an index (Nov 4 2026): live cases through
 * `by_deleted_at`; each case's account once, its user by id, its auth accounts
 * through `userIdAndProvider` and its profile through `by_user_id`; and each
 * case's reminders already sent through `notifications.by_case_id`. It had read
 * every profile, user, auth account, reminder and case through `.filter()`, the
 * whole of each table, every morning. The reminders are the same, in the same
 * (case creation) order.
 */
export const getCasesNeedingReminders = internalQuery({
  // State's weekly NVC dates, newest first (lib/nvcDayNotice.ts), and the consulates people report interviews at again
  // (lib/caseNotices.ts), which the daily run reads before it asks.
  // `made` is one read of reminderReads; without it, every live case. `since`: the first day of a stretch the run failed
  // through, whose missed reminders go now (lib/missedReminders.ts).
  args: { nvc: v.optional(v.array(nvcReadingValidator)), again: v.optional(interviewsAgainValidator), made: v.optional(madeValidator), since: v.optional(v.string()) },
  handler: async (ctx, { nvc, again, made = { after: 0, until: Number.MAX_SAFE_INTEGER }, since }): Promise<DeadlineReminder[]> => {
    const reminders: DeadlineReminder[] = [];
    // The days a passport, an I-94 and a visa stamp end are reminded only while their switch is on.
    const docsOpen = personalDocDatesOpen();

    // An account's address (only when it's live and verified) and its newest
    // live profile, read once per account.
    const accounts = new Map<Id<"users">, { email: string | undefined; profile: Doc<"userProfiles"> | undefined; switches: EmailedDeadlineSwitches; roadDays: boolean; asylumFee: boolean; notices: NoticeUses; nvcDay: boolean; todos: boolean }>();
    const accountOf = async (userId: Id<"users">) => {
      const held = accounts.get(userId);
      if (held) return held;
      const user = await ctx.db.get(userId);
      const email =
        user && user.deletedAt === undefined && user.email && (await isEmailVerified(ctx, userId))
          ? user.email
          : undefined;
      let profile: Doc<"userProfiles"> | undefined;
      for await (const p of ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", userId))
        .order("desc")) {
        if (p.deletedAt === undefined) {
          profile = p;
          break;
        }
      }
      const account = { email, profile, switches: emailedDeadlineSwitches(user, profile), roadDays: roadDaysFor(user), asylumFee: asylumFeeRemindersFor(user), notices: noticeUsesFor(user), nvcDay: savedFactUseFor(user, "nvcDay"), todos: savedFactUseFor(user, "todoReminders") };
      accounts.set(userId, account);
      return account;
    };

    // The visa statuses people keep, by case (convex/visaStatus.ts): none while their switch is off.
    const visaLooks = new Map<Id<"cases">, { status: string; checkedOn: string }>();
    if (visaStatusOpen()) {
      for await (const r of ctx.db.query("visaStatuses")) visaLooks.set(r.caseId, { status: r.status, checkedOn: r.checkedOn });
    }

    // Every live case, oldest first. The onboarding sample case is demo data:
    // it never makes a reminder, a notification or an email.
    for await (const caseDoc of ctx.db
      .query("cases")
      .withIndex("by_deleted_at", (q) => q.eq("deletedAt", undefined).gt("_creationTime", made.after).lte("_creationTime", made.until))) {
      if (caseDoc.caseStatus === "closed" || caseDoc.isSample === true) continue;

      const { email: userEmail, profile, switches, roadDays, asylumFee, notices, nvcDay, todos } = await accountOf(caseDoc.userId);
      // Skip if no email address
      if (!userEmail) continue;

      // The reminders this case has already had, keyed for O(1) lookup.
      const existingKeys = new Set<string>();
      const told = new Map<string, number[]>();
      for await (const notif of ctx.db
        .query("notifications")
        .withIndex("by_case_id", (q) => q.eq("caseId", caseDoc._id))) {
        // An RFI or RFE reminder is stored under its own type (deadlineDigest.ts), so all three count as sent:
        // with "deadline_reminder" alone, a second run on the same day sent those two again.
        if (REMINDER_NOTIFICATION_TYPES.has(notif.type) && notif.deadlineType && notif.daysUntilDeadline !== undefined) {
          // Keyed by the deadline's own day, so a reminder for an earlier deadline of the same kind (a second RFE, the
          // next card's expiry) never stands in for a later one. A row without a day counts for every day.
          existingKeys.add(`${caseDoc._id}:${notif.deadlineType}:${notif.deadlineDate ?? "*"}:${notif.daysUntilDeadline}`);
          const deadline = `${notif.deadlineType}:${notif.deadlineDate ?? "*"}`;
          told.set(deadline, [...(told.get(deadline) ?? []), notif.daysUntilDeadline]);
        }
      }

      const userPrefs = profile ? buildUserNotificationPrefs(profile) : getDefaultPrefs();
      const reminderDays = profile?.reminderDaysBefore ?? DEFAULT_REMINDER_DAYS;
      const userTz = profile?.timezone || DEFAULT_USER_TIMEZONE;
      // No reminder day before the case was made was ever missed.
      const madeOn = easternDay(caseDoc._creationTime);
      // Whose case it is and who's told: the same on every reminder of it.
      const given = givenNameOf(caseDoc);
      const ofCase = {
        userId: caseDoc.userId,
        caseId: caseDoc._id,
        employerName: caseDoc.employerName,
        beneficiaryIdentifier: caseDoc.beneficiaryIdentifier ?? "",
        ...given,
        ...(!given.roadName && (switches.ownWords || isOwnCaseMarked(caseDoc)) ? { whose: whoseWord(caseDoc.householdRole) } : {}),
        userEmail,
        userPrefs,
      };

      // Helper to check and add deadline reminders.
      // Uses timezone-aware "today" based on the deadline type's timezone rule.
      const checkDeadline = (
        deadlineDate: string | undefined,
        deadlineType: DeadlineNotificationType,
        tzDeadlineType: DeadlineType,
        requestForm?: string,
        adName?: string,
        requestNotice?: string
      ) => {
        if (!deadlineDate) return;

        const daysUntil = daysUntilDeadline(deadlineDate, tzDeadlineType, userTz);
        const late =
          since !== undefined &&
          reminderMissed({
            daysUntil,
            reminderDays: reminderDays.map(Number),
            daysSince: daysBetween(since > madeOn ? since : madeOn, getTodayForDeadline(tzDeadlineType, userTz)),
            told: [...(told.get(`${deadlineType}:${deadlineDate}`) ?? []), ...(told.get(`${deadlineType}:*`) ?? [])],
          });

        // Check if this matches any reminder interval
        for (const daysBefore of reminderDays) {
          if (late || daysUntil === Number(daysBefore) || daysUntil === 0 || daysUntil < 0) {
            // For overdue, only send once (at days = -1 to avoid spam)
            if (daysUntil < 0 && daysUntil !== -1) continue;

            // Check for deduplication: this deadline's day, or a row that kept no day.
            if (
              existingKeys.has(`${caseDoc._id}:${deadlineType}:${deadlineDate}:${daysUntil}`) ||
              existingKeys.has(`${caseDoc._id}:${deadlineType}:*:${daysUntil}`)
            ) {
              continue;
            }

            reminders.push({
              ...ofCase,
              deadlineType,
              ...(requestForm ? { requestForm } : {}),
              ...(requestNotice ? { requestNotice } : {}),
              ...((requestForm || requestNotice) && isOwnFilingRequest(caseDoc.caseBasis, { form: requestForm, notice: requestNotice }) ? { ownFiling: true } : {}),
              ...(adName ? { adName } : {}),
              ...(switches.ownWords ? { ownWords: true } : {}),
              deadlineDate,
              daysUntilDeadline: daysUntil,
            });

            // Only add once per deadline type (use the closest matching interval)
            break;
          }
        }
      };

      // What to remind about comes from the central deadline rules: the same
      // list the dashboard, case cards and calendar show.
      for (const d of whileSwitchesOpen(extractReminderDeadlines(withPersonalDocDatesWhileOpen(caseDoc, docsOpen), userTz), switches)) {
        checkDeadline(d.date, d.type, d.type, d.requestForm, d.adName, d.requestNotice);

        // A passport's or an I-94's one earlier reminder, months ahead of those days (earlyReminderDue).
        if (
          hasEarlyReminder(d.type) &&
          earlyReminderDue({
            type: d.type,
            ends: d.date,
            today: getTodayForDeadline(d.type, userTz),
            furthestReminderDay: Math.max(0, ...reminderDays.map(Number)),
            saved: caseDoc.earlyReminderFor?.includes(d.type) ?? false,
            told: caseDoc.noticesTold ?? [],
          })
        ) {
          reminders.push({
            ...ofCase,
            deadlineType: d.type,
            early: true,
            deadlineDate: d.date,
            daysUntilDeadline: daysUntilDeadline(d.date, d.type, userTz),
          });
        }
      }

      // An immigration court case's hearings (lib/courtHearings.ts): each one a reminder day away, or on its day, in
      // the person's own time zone. Never after the hearing. Two hearings on one day make one reminder.
      if (HEARING_DATES_OPEN) {
        const today = getTodayInTimezone(userTz);
        for (const { hearing, daysUntil } of hearingRemindersDue(caseDoc.courtHearings, today, reminderDays.map(Number))) {
          const key = `${caseDoc._id}:${HEARING_REMINDER_TYPE}:${hearing.date}:${daysUntil}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          reminders.push({
            ...ofCase,
            deadlineType: HEARING_REMINDER_TYPE,
            deadlineDate: hearing.date,
            daysUntilDeadline: daysUntil,
          });
        }
      }

      // The person's own to-dos (lib/todos.ts): one reminder a day of them, on the same reminder days as a deadline,
      // the day itself and once the day after.
      if (todos) {
        const today = getTodayInTimezone(userTz);
        for (const { day, words } of todosByDay(caseDoc)) {
          const daysUntil = daysBetween(today, day);
          if (!(reminderDays.map(Number).includes(daysUntil) || daysUntil === 0 || daysUntil === -1)) continue;
          if (existingKeys.has(`${caseDoc._id}:${TODO_TYPE}:${day}:${daysUntil}`)) continue;
          reminders.push({ ...ofCase, deadlineType: TODO_TYPE, todo: words, deadlineDate: day, daysUntilDeadline: daysUntil });
        }
      }

      // An asylum case's interview (lib/asylumInterview.ts), like a hearing: keyed by its day, so a moved one is reminded again.
      {
        const today = getTodayInTimezone(userTz);
        const daysUntil = asylumInterviewReminderDue(caseDoc, today, reminderDays.map(Number));
        if (daysUntil !== null && caseDoc.asylumInterviewDate) {
          const key = `${caseDoc._id}:${ASYLUM_INTERVIEW_REMINDER_TYPE}:${caseDoc.asylumInterviewDate}:${daysUntil}`;
          if (!existingKeys.has(key)) {
            existingKeys.add(key);
            reminders.push({
              ...ofCase,
              deadlineType: ASYLUM_INTERVIEW_REMINDER_TYPE,
              deadlineDate: caseDoc.asylumInterviewDate,
              daysUntilDeadline: daysUntil,
            });
          }
        }
      }

      // A visa status that can still change, every week since the person last looked (lib/visaLooks.ts).
      {
        const look = isUserSuspended(profile) ? undefined : visaLooks.get(caseDoc._id);
        const today = getTodayInTimezone(userTz);
        if (look && lookAgainDue(look, today) && !existingKeys.has(`${caseDoc._id}:${VISA_LOOK_REMINDER_TYPE}:${today}:0`)) {
          reminders.push({
            ...ofCase,
            deadlineType: VISA_LOOK_REMINDER_TYPE,
            deadlineDate: today,
            daysUntilDeadline: 0,
          });
        }
      }

      // The National Visa Center has reached the case's own day (lib/nvcDayNotice.ts): once a step, for good.
      if (nvcDay && nvc && !isUserSuspended(profile)) {
        const today = getTodayInTimezone(userTz);
        const reached = nvcNewlyReached(caseDoc, nvc, today);
        if (reached && !caseDoc.nvcDaysTold?.includes(reached.key)) {
          reminders.push({
            ...ofCase,
            deadlineType: NVC_DAY_TYPES[reached.key],
            deadlineDate: today,
            daysUntilDeadline: 0,
          });
        }
      }

      // The notices about the person's own case (lib/caseNotices.ts), each told once.
      if (!isUserSuspended(profile)) {
        const today = getTodayInTimezone(userTz);
        for (const { type, key } of caseNoticesDue(caseDoc, notices, sideOf(profile) === "waiting", today, again)) {
          reminders.push({
            ...ofCase,
            deadlineType: type,
            noticeKey: key,
            deadlineDate: today,
            daysUntilDeadline: 0,
          });
        }
      }

      // A DACA, TPS or asylum case's days (lib/roadDays.ts) and the annual asylum fee (lib/asylumFee.ts), each for an
      // account that allows it: keyed by the day too.
      if (roadDays || asylumFee) {
        const today = getTodayInTimezone(userTz);
        const onDays = reminderDays.map(Number);
        for (const d of [...(roadDays ? roadDaysDue(caseDoc, today, onDays) : []), ...(asylumFee ? asylumFeeReminder(caseDoc, today, onDays) : [])]) {
          const key = `${caseDoc._id}:${d.type}:${d.date}:${d.daysUntil}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          reminders.push({
            ...ofCase,
            deadlineType: d.type,
            deadlineDate: d.date,
            daysUntilDeadline: d.daysUntil,
          });
        }
      }
    }

    return reminders;
  },
});

/**
 * Get users who have opted into weekly digest emails.
 * Filters by emailWeeklyDigest preference (defaults to true for new users).
 */
export const getUsersForWeeklyDigest = internalQuery({
  args: {},
  handler: async (ctx): Promise<Array<{
    userId: Id<"users">;
    email: string;
    userName: string;
    profile: Doc<"userProfiles">;
  }>> => {
    // Get profiles with weekly digest enabled
    const profiles = await ctx.db
      .query("userProfiles")
      .filter((q) =>
        q.and(
          q.eq(q.field("deletedAt"), undefined),
          q.eq(q.field("emailNotificationsEnabled"), true),
          // emailWeeklyDigest defaults to true, so we check for !== false
          q.neq(q.field("emailWeeklyDigest"), false)
        )
      )
      .collect();

    const results: Array<{
      userId: Id<"users">;
      email: string;
      userName: string;
      profile: Doc<"userProfiles">;
    }> = [];

    const verifiedUserIds = await getVerifiedUserIds(ctx);

    for (const profile of profiles) {
      const user = await ctx.db.get(profile.userId);
      if (user?.email && !user.deletedAt && verifiedUserIds.has(profile.userId)) {
        results.push({
          userId: profile.userId,
          email: user.email,
          userName: accountFirstName(profile, user) ?? (user.email.split("@")[0] || "there"),
          profile,
        });
      }
    }

    return results;
  },
});

// ============================================================================
// ACTIONS
// ============================================================================

// The daily reminder sweep is deadlineDigest.runDeadlineReminders, which
// reads getCasesNeedingReminders above.


/**
 * Hourly cleanup: Delete read notifications older than 90 days.
 *
 * Keeps:
 * - All unread notifications (regardless of age)
 * - Read notifications newer than 90 days
 *
 * Deletes:
 * - Read notifications older than 90 days
 */
export const cleanupOldNotifications = internalAction({
  args: {},
  handler: async (ctx): Promise<{ deleted: number }> => {
    const ninetyDaysAgo = Date.now() - 90 * MS_PER_DAY;

    // Get old read notifications
    const oldNotifications = await ctx.runQuery(
      internal.scheduledJobs.getOldReadNotifications,
      { olderThan: ninetyDaysAgo }
    );

    let deleted = 0;
    for (const notificationId of oldNotifications) {
      await ctx.runMutation(internal.scheduledJobs.deleteNotification, {
        notificationId,
      });
      deleted++;
    }

    return { deleted };
  },
});

/**
 * Query for old read notifications (helper for cleanup action).
 */
export const getOldReadNotifications = internalQuery({
  args: {
    olderThan: v.number(),
  },
  handler: async (ctx, { olderThan }): Promise<Id<"notifications">[]> => {
    const notifications = await ctx.db
      .query("notifications")
      .filter((q) =>
        q.and(
          q.eq(q.field("isRead"), true),
          q.lt(q.field("createdAt"), olderThan)
        )
      )
      .take(NOTIFICATION_CLEANUP_BATCH);

    return notifications.map((n) => n._id);
  },
});

/**
 * Delete a single notification (helper for cleanup action).
 */
export const deleteNotification = internalMutation({
  args: {
    notificationId: v.id("notifications"),
  },
  handler: async (ctx, { notificationId }) => {
    await ctx.db.delete(notificationId);
  },
});

/**
 * Weekly digest email sender.
 *
 * Sends a summary email containing:
 * - Overdue deadlines (past due)
 * - Upcoming deadlines (next 7 days)
 * - Later deadlines (days 8-14)
 * - Recent case updates (last 7 days)
 * - Unread notification count
 *
 * While email is scarce (Resend's free 100 a day), it goes only in a week something
 * changed: a case was updated or a deadline passed. With a paid allowance it goes
 * every week to anyone with an active case (convex/lib/emailAllowance.ts).
 *
 * Someone waiting on their own green card (convex/lib/audience.ts sideOf) gets the same
 * email led by their roads instead of the case manager's tiles; who gets it, and when,
 * is the same rule for both sides.
 *
 * Either side's email carries that week's bulletin digest after the cases when the person
 * also takes it (convex/newsletter.ts foldFor), so they get one email that week, not two.
 *
 * The day's deadline reminders go in it too, first, instead of in an email of their own (convex/deadlineDigest.ts).
 */
/** The employer-wide moves in the daily sweep's employer_stages document, by employer slug; none when it's stale. */
async function readEmployerMovesBySlug(): Promise<Map<string, EmployerMove[]>> {
  const row = await one("SELECT json, computed_at FROM perm_docs WHERE key = ?", ["employer_stages"]);
  const doc = row && typeof row.json === "string" ? parseEmployerStagesDoc(row.json, Number(row.computed_at), Date.now()) : null;
  const bySlug = new Map<string, EmployerMove[]>();
  for (const m of doc ? employerMoves(doc) : []) {
    if (!m.slug) continue;
    const list = bySlug.get(m.slug);
    if (list) list.push(m);
    else bySlug.set(m.slug, [m]);
  }
  return bySlug;
}

/** The policy feed's notices from the last 7 days, newest first (at most 60: a week's feed is a few dozen). */
async function readWeekNotices(): Promise<WeekNotice[]> {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);
  const got = await rows(
    `SELECT title, type, publication_date, html_url FROM policy_notices WHERE publication_date >= ? AND ${SHOWN_NOTICE} ORDER BY publication_date DESC LIMIT 60`,
    [since],
  );
  return got.flatMap((r) =>
    typeof r.title === "string" && typeof r.html_url === "string" && typeof r.publication_date === "string"
      ? [{ title: r.title.slice(0, 300), type: typeof r.type === "string" ? r.type : "Notice", date: r.publication_date.slice(0, 10), url: r.html_url }]
      : [],
  );
}

type StepFigureSource = StepFiguresPayload["unreadable"][number];

/**
 * The step figures the app dates a pending USCIS step with, as /api/step-estimates answers a case's page
 * (src/lib/stepFiguresRequest.ts says which, buildStepFigures builds them), read for one Monday send: the receipt
 * sample and each group's reports once, each field office's own the first time a road there needs it, and each
 * request's figures built once. USCIS's posting comes in already read. A source that can't be read is left out as the
 * route leaves it out; with none of the three read there are no figures, as the route's 503 leaves the page none.
 */
function stepFiguresForSend(posted: { doc: UscisPosted | null; failed: boolean }, today: string) {
  const once = new Map<string, Promise<unknown>>();
  const remember = <T,>(key: string, read: () => Promise<T>): Promise<T> => {
    if (!once.has(key)) once.set(key, read());
    return once.get(key) as Promise<T>;
  };
  // Each read says whether it failed, so one source's failure never costs the others.
  const settled = <T,>(read: () => Promise<T | null>): Promise<{ value: T | null; failed: boolean }> =>
    read().then(
      (value) => ({ value, failed: false }),
      (error: unknown) => {
        log.warn("Weekly digest: a step figure source unreadable, left out", { error: error instanceof Error ? error.message : String(error) });
        return { value: null, failed: true };
      },
    );
  const sample = () =>
    remember("sample", () =>
      settled(async () => {
        const row = await one("SELECT json FROM perm_docs WHERE key = ?", ["uscis_sample_months"]);
        return row && typeof row.json === "string" ? (JSON.parse(row.json) as SampleMonthsDoc) : null;
      }),
    );
  const summary = <T extends ReportedSummary | PlaceSummary>(key: string) =>
    remember(`summary:${key}`, () =>
      settled(async () => {
        const row = await one("SELECT body FROM reported_summary WHERE key = ?", [key]);
        return parseSummary<T>(row && typeof row.body === "string" ? row.body : null);
      }),
    );
  // A naturalization road's office line, as the route sends it: USCIS's monthly report beside the sample, then the office's quarters.
  const n400Line = (office: { code: string; name: string }, held: SampleMonthsDoc | null) =>
    remember(`n400Line:${office.code}`, () =>
      settled(async () => {
        const row = await one("SELECT json FROM perm_docs WHERE key = ?", ["uscis_monthly_forms"]);
        const country = countryRun(row && typeof row.json === "string" ? parseUscisMonthly(row.json) : null, held);
        if (country.length === 0) return null;
        const list = await rows(`${N400_COUNTS_SELECT} WHERE code = ? AND quarter_end >= ? ORDER BY fy, quarter`, [office.code, firstQuarterEnd(country)]);
        const counts = n400CountsOf(country, list);
        return counts ? { office: office.code, name: office.name, counts } : null;
      }),
    );
  const build = async ({ reported, office, quarterly, other }: StepFiguresRequest): Promise<StepFiguresPayload | null> => {
    const [s, r, o, forms] = await Promise.all([
      sample(),
      reported ? summary<ReportedSummary>(reportedSummaryKey(reported)) : Promise.resolve({ value: null, failed: false }),
      reported && office ? summary<PlaceSummary>(reportedSummaryKey(reported, office.code)) : Promise.resolve({ value: null, failed: false }),
      // Another form's reported days are beside everyone's, as the route reads them.
      other ? summary<ReportedSummary>(reportedSummaryKey("employment")) : Promise.resolve({ value: null, failed: false }),
    ]);
    const unreadable: StepFigureSource[] = [...(posted.failed ? ["posted" as const] : []), ...(s.failed ? ["sample" as const] : []), ...(r.failed ? ["reported" as const] : [])];
    if (unreadable.length === 3) return null;
    const line = quarterly === "n400" && office ? await n400Line(office, s.value) : null;
    return buildStepFigures({
      n400Line: line?.value ?? null,
      posted: posted.doc,
      sample: s.value,
      summary: r.value as ReportedSummary | null,
      today,
      basis: reported,
      unreadable,
      office: office ? { ...office, summary: o.value as PlaceSummary | null } : null,
      other: other ? { ...other, reports: forms.value as ReportedSummary | null } : null,
    });
  };
  /** The figures a saved case's pages are dated from. */
  return (c: Record<string, unknown>): Promise<StepFiguresPayload | null> => {
    const request = stepFiguresRequestOf(c);
    return remember(`figures:${request.reported ?? "none"}:${request.office?.code ?? ""}:${request.quarterly ?? ""}:${request.other ? `${request.other.id}:${request.other.visa ?? ""}` : ""}`, () => build(request));
  };
}

/** Each DOL case number's employer slug: DOL's live record first, the disclosure file's for a case it no longer lists. */
async function employerSlugsOf(caseNumbers: readonly string[]): Promise<Map<string, string>> {
  const unique = [...new Set(caseNumbers)];
  const marks = placeholders(unique.length);
  const out = new Map<string, string>();
  if (!marks) return out;
  const found = await rows(
    `SELECT case_number, employer_slug, 0 AS pick FROM perm_live_recent WHERE case_number IN (${marks}) AND employer_slug IS NOT NULL
     UNION ALL
     SELECT case_number, employer_slug, 1 AS pick FROM perm_cases WHERE case_number IN (${marks}) AND employer_slug IS NOT NULL`,
    [...unique, ...unique],
  );
  for (const r of [...found].sort((a, b) => Number(a.pick) - Number(b.pick))) {
    const n = String(r.case_number);
    if (!out.has(n) && typeof r.employer_slug === "string" && r.employer_slug) out.set(n, r.employer_slug);
  }
  return out;
}

export const sendWeeklyDigest = internalAction({
  args: {},
  handler: async (ctx): Promise<{ sent: number; skipped: number }> => {
    // Get users who should receive digest
    const users = await ctx.runQuery(internal.scheduledJobs.getUsersForWeeklyDigest);

    let sent = 0;
    let skipped = 0;

    // Stagger emails by 1000ms each to stay under Resend's 2 req/sec rate limit.
    // sendEmailWithRetry adds additional backoff on 429 errors.
    let emailIndex = 0;

    // The weekly bulletin digest's issue for this week, built this morning under the same UTC day (convex/crons.ts).
    const weekOf = new Date().toISOString().slice(0, 10);

    // The week's employer-wide moves (the daily sweep's employer_stages document), read once for every waiting
    // account's roads. A failed read leaves the employer lines out, never the email.
    const employerMovesBySlug = await readEmployerMovesBySlug().catch((error: unknown) => {
      log.warn("Weekly digest: employer moves unreadable, sent without them", { error: error instanceof Error ? error.message : String(error) });
      return new Map<string, EmployerMove[]>();
    });
    // USCIS's posting, read once: its cutoffs so each road can say when its pending step may be asked about (the
    // "you can ask USCIS now" note), and its times for the step figures below. A failed read leaves the note out,
    // never the email.
    const posted = await readUscisPosted().then(
      (doc) => ({ doc, failed: false }),
      (error: unknown) => {
        log.warn("Weekly digest: USCIS's posting unreadable, sent without the ask-now notes", { error: error instanceof Error ? error.message : String(error) });
        return { doc: null, failed: true };
      },
    );
    const posting = inquiryPostingOf(posted.doc);
    // State's newest NVC week, for a manager's cases waiting there. Unread, the summary goes without the line.
    const nvcNewest = nvcDayNoticeOpen()
      ? await one("SELECT json FROM perm_docs WHERE key = 'nvc_timeframes'").then(
          (row) => nvcReadingsOf(row?.json)[0],
          (error: unknown) => {
            log.warn("Weekly digest: the NVC dates unreadable, sent without them", { error: error instanceof Error ? error.message : String(error) });
            return undefined;
          },
        )
      : undefined;
    // The step figures a road's pending USCIS step is dated by on the home and the case page, so the email says when
    // it's likely decided in the app's own words. Read as roads need them; a read that fails leaves the line out.
    const stepFiguresOf = stepFiguresForSend(posted, easternDay());
    // The week's notices from the policy feed, matched to each road by what it is (roadNewsLines).
    // The newest Final Action chart, so each road's visa step says whether a number is available (never a filed
    // I-485 standing in for it). Unread, the steps stay open.
    const finalAction = await readFinalActionJson();
    // Where DOL is in its two lines, for a road waiting there. Unread, the email goes without the line.
    const dolLines = await readDolLines(easternDay());
    const news = await readWeekNotices().catch((error: unknown) => {
      log.warn("Weekly digest: policy notices unreadable, sent without the road news", { error: error instanceof Error ? error.message : String(error) });
      return [];
    });

    for (const { userId, email, userName, profile } of users) {
      let step = "initializing";
      try {
        // Get all deadlines for digest (overdue + next 14 days)
        step = "fetching deadlines";
        const rawDeadlines = await ctx.runQuery(
          internal.scheduledJobs.getDeadlinesForDigest,
          { userId }
        );

        // Get recently updated cases (last 7 days)
        step = "fetching case updates";
        const rawCaseUpdates = await ctx.runQuery(
          internal.scheduledJobs.getRecentlyUpdatedCases,
          { userId }
        );

        // Get active case count
        step = "fetching active case count";
        const totalActiveCases = await ctx.runQuery(
          internal.scheduledJobs.getActiveCaseCountForUser,
          { userId }
        );

        // Get unread notification count
        step = "fetching unread count";
        const unreadNotificationCount = await ctx.runQuery(
          internal.scheduledJobs.getUnreadCountForUser,
          { userId }
        );

        // Build digest content
        step = "building digest content";
        const digestContent = buildDigestContent({
          userName,
          userEmail: email,
          totalActiveCases,
          unreadNotificationCount,
          rawDeadlines,
          rawCaseUpdates,
        });

        // While email is scarce, a summary goes only in a week something
        // changed; with enough of it, every week (convex/lib/emailAllowance.ts).
        // The cases a firm shares with them count as theirs for whether the email goes, and the week's moves on them too.
        step = "fetching shared cases";
        const today = easternDay();
        const sharedRows = sharedDatesOpen()
          ? await ctx
              .runQuery(internal.scheduledJobs.getSharedRoadsForUser, {
                userId,
                today,
                dolLines,
                ...(posting ? { posting } : {}),
                ...(news.length > 0 ? { news } : {}),
              })
              .catch((error: unknown) => {
                log.warn("Weekly digest: the shared cases failed, left out", { error: error instanceof Error ? error.message : String(error) });
                return [];
              })
          : [];
        // What a firm asks them for on a shared case. A waiting ask counts as something to say.
        const asks = await ctx.runQuery(internal.clientAsks.mondayLines, { userId }).catch((error: unknown) => {
          log.warn("Weekly digest: what a firm asked for failed, left out", { error: error instanceof Error ? error.message : String(error) });
          return [];
        });
        const changed = weekHadChange(rawCaseUpdates, rawDeadlines) || sharedRows.some((r) => r.moves.length > 0) || asks.length > 0;
        const worthSending = summaryWorthSending({
          savingEmail: savingEmail(),
          changed,
          totalActiveCases: totalActiveCases + Math.max(sharedRows.length, asks.length > 0 ? 1 : 0),
        });
        if (!worthSending) {
          skipped++;
          continue;
        }

        // Someone waiting on their own green card gets their roads first (convex/lib/digestRoads.ts); a case
        // manager's summary, or a waiting account with no green card road, goes exactly as before.
        let content: DigestContent = asks.length > 0 ? { ...digestContent, asks } : digestContent;
        const onRoads = new Set<string>();
        const told: (EmailedEstimate & { caseId: Id<"cases"> })[] = [];
        // Each row with its employer's week and when its pending step is likely decided, as the email prints it.
        const toRoads = async (roadRows: readonly DigestRoadRow[]): Promise<DigestRoad[]> => {
          // Each road's employer, by its DOL case number (the number itself never goes into the email).
          step = "reading the roads' employers";
          const slugs =
            employerMovesBySlug.size === 0
              ? new Map<string, string>()
              : await employerSlugsOf(roadRows.flatMap((r) => (r.caseNumber ? [r.caseNumber] : []))).catch(() => new Map<string, string>());
          // When the step each road is on is likely decided, from the figures the app reads for that case.
          step = "dating the roads' pending steps";
          const decisionLines = await Promise.all(
            roadRows.map(async ({ decision, from }) => {
              if (!decision) return null;
              try {
                const figures = await stepFiguresOf(decision.case as unknown as Record<string, unknown>);
                const line = roadDecisionLine(figures, decision, today);
                const now = line && !from && estimateMovedOpen() ? roadDecisionWindow(figures, decision, today) : null;
                // A shared case's last range isn't kept: that record is of the account's own cases.
                if (!line || !now) return line ? { line, moved: null } : null;
                // The move is an extra: a read that fails leaves the line as it was, and the last range as kept.
                const caseId = decision.case._id as Id<"cases">;
                try {
                  const was = await ctx.runQuery(internal.emailedEstimates.lastFor, { userId, caseId });
                  const moved = estimateMovedLine(was, now);
                  // A range inside the rounding keeps the older one, so a slow drift is said once it adds up.
                  if (!was || moved || was.step !== now.step) told.push({ caseId, ...now, on: today });
                  return { line, moved };
                } catch (error) {
                  log.warn("Weekly digest: the last emailed estimate is unreadable, the move left out", { error: error instanceof Error ? error.message : String(error) });
                  return { line, moved: null };
                }
              } catch (error) {
                log.warn("Weekly digest: a road's decision line failed, left out", { error: error instanceof Error ? error.message : String(error) });
                return null;
              }
            }),
          );
          return roadRows.map(({ caseNumber, decision: _decision, ...road }, i) => {
            const slug = caseNumber ? slugs.get(caseNumber) : undefined;
            if (slug) onRoads.add(slug);
            const employer = slug ? employerWeekLines(employerMovesBySlug.get(slug), today) : [];
            const dated = withDecisionLine(road, decisionLines[i]?.line ?? null, decisionLines[i]?.moved ?? null);
            return employer.length > 0 ? { ...dated, employer } : dated;
          });
        };
        if (sideOf(profile) === "waiting") {
          step = "fetching roads";
          const roadArgs = { userId, today, updatedCaseIds: rawCaseUpdates.map((u) => u.caseId), ...(finalAction ? { finalAction } : {}) };
          // The ask-now notes and the road news are extras: a read that fails with them is read again without them,
          // so they can never cost anyone their email.
          const roadRows = await ctx
            .runQuery(internal.scheduledJobs.getDigestRoadsForUser, {
              ...roadArgs,
              dolLines,
              ...(posting ? { posting } : {}),
              ...(news.length > 0 ? { news } : {}),
            })
            .catch((error: unknown) => {
              log.warn("Weekly digest: roads with notes failed, read again without them", { error: error instanceof Error ? error.message : String(error) });
              return ctx.runQuery(internal.scheduledJobs.getDigestRoadsForUser, roadArgs);
            });
          // A shared case leads the email with their roads, or on its own when they keep no case at all; under a summary
          // of cases that are no road, it has a part of its own.
          const leading = roadRows.length > 0 || totalActiveCases === 0 ? [...roadRows, ...sharedRows] : [];
          if (leading.length > 0) content = { ...content, roads: await toRoads(leading) };
        }
        if (!content.roads && sharedRows.length > 0) content = { ...content, shared: await toRoads(sharedRows) };

        // The employers they follow and, for someone managing cases, the ones on them. An extra: a read that fails
        // leaves the lines out, never the email.
        if (employerWeekOpen() && employerMovesBySlug.size > 0) {
          step = "reading their employers' week";
          try {
            const { followed, caseNumbers } = await ctx.runQuery(internal.employerWeek.sourcesFor, { userId, email, withCases: sideOf(profile) === "managing" });
            const theirs = caseNumbers.length > 0 ? await employerSlugsOf(caseNumbers) : new Map<string, string>();
            const employers = employersWeek([...followed, ...theirs.values()], employerMovesBySlug, easternDay(), onRoads);
            if (employers.length > 0) content = { ...content, employers };
          } catch (error) {
            log.warn("Weekly digest: the employers' week failed, left out", { error: error instanceof Error ? error.message : String(error) });
          }
        }

        // Their cases waiting on NVC, for someone managing cases. An extra too.
        if (nvcNewest && sideOf(profile) === "managing") {
          step = "counting their cases at NVC";
          try {
            const nvc = nvcWeekLine(await ctx.runQuery(internal.nvcDayNotices.waitingFor, { userId }), nvcNewest);
            if (nvc) content = { ...content, nvc };
          } catch (error) {
            log.warn("Weekly digest: the cases at NVC failed, left out", { error: error instanceof Error ? error.message : String(error) });
          }
        }

        // One Monday email per person: someone who also takes the weekly bulletin digest gets this week's issue
        // after their cases, and Tuesday's send leaves them out (convex/newsletter.ts foldFor).
        step = "reading the week's digest";
        const fold = await ctx.runQuery(internal.newsletter.foldFor, { email, userId, weekOf });

        step = "scheduling email";
        const delayMs = emailIndex * 1000;
        await ctx.scheduler.runAfter(delayMs, internal.notificationActions.sendWeeklyDigestEmail, {
          to: email,
          digestContent: content,
          ...(content.employers ? { employersFor: userId } : {}),
          ...(sharedRows.length > 0 || asks.length > 0 ? { sharedFor: userId } : {}),
          ...(fold ? { fold } : {}),
          ...(profile.mondayRemindersJob ? { remindersJob: profile.mondayRemindersJob } : {}),
        });

        emailIndex++;
        sent++;

        // The ranges this email gives, for the next one. A failed write costs only that comparison.
        if (told.length > 0) {
          await ctx.runMutation(internal.emailedEstimates.keep, { userId, told }).catch((error: unknown) => {
            log.warn("Weekly digest: the emailed estimates weren't kept", { resourceId: userId, error: error instanceof Error ? error.message : String(error) });
          });
        }

        // A summary that carried news holds this week's check-in note back a week (convex/checkInEmail.ts). A failed
        // mark never costs the summary: at worst the note goes the same week.
        if (changed) {
          await ctx.runMutation(internal.checkInEmail.markMondayNews, { userId, today: easternDay() }).catch((error: unknown) => {
            log.warn("Weekly digest: the check-in's news mark failed", { resourceId: userId, error: error instanceof Error ? error.message : String(error) });
          });
        }
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        log.error('Weekly digest failed for user', {
          resourceId: userId,
          step,
          error: errorMessage,
        });
        await recordError(ctx, "cron", "scheduledJobs.sendWeeklyDigest.process", error, { userId, extra: step });
        skipped++;
      }
    }

    log.info('Weekly digest complete', { sent, skipped });
    return { sent, skipped };
  },
});

/**
 * Get all deadlines for digest (overdue + next 14 days).
 * Returns raw deadline data for transformation by digestHelpers.
 */
export const getDeadlinesForDigest = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }): Promise<RawDeadlineData[]> => {
    // Look up user timezone for timezone-aware "today" resolution
    const userProfile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const userTz = userProfile?.timezone || DEFAULT_USER_TIMEZONE;

    // Use the most conservative "today" (UTC) for date range filtering.
    // Per-deadline timezone resolution happens in daysUntil calculation.
    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);

    // Include deadlines from 30 days ago (to capture overdue) to 14 days ahead
    const pastDate = new Date(todayUtc.getTime() - 30 * MS_PER_DAY);
    const futureDate = new Date(todayUtc.getTime() + 14 * MS_PER_DAY);
    const pastDateStr = pastDate.toISOString().split("T")[0]!;
    const futureDateStr = futureDate.toISOString().split("T")[0]!;

    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .filter((q) =>
        q.and(
          q.eq(q.field("deletedAt"), undefined),
          q.neq(q.field("caseStatus"), "closed"),
          q.neq(q.field("isSample"), true)
        )
      )
      .collect();

    const deadlines: RawDeadlineData[] = [];
    const user = await ctx.db.get(userId);
    const switches = emailedDeadlineSwitches(user, userProfile);

    for (const caseDoc of cases) {
      const addDeadline = (date: string | undefined, type: string, tzType: DeadlineType, requestForm?: string, adName?: string, requestNotice?: string) => {
        if (!date) return;
        if (date >= pastDateStr && date <= futureDateStr) {
          const daysUntil = daysUntilDeadline(date, tzType, userTz);
          deadlines.push({
            caseId: caseDoc._id,
            employerName: caseDoc.employerName,
            beneficiaryIdentifier: caseDoc.beneficiaryIdentifier ?? "",
            ...givenNameOf(caseDoc),
            deadlineType: type,
            ...(requestForm ? { requestForm } : {}),
            ...(requestNotice ? { requestNotice } : {}),
            ...(adName ? { adName } : {}),
            ...(switches.ownWords ? { ownWords: true } : {}),
            deadlineDate: date,
            daysUntil,
          });
        }
      };

      // The central deadline rules, as in the reminders above, the personal document days only while their switch is on.
      for (const d of whileSwitchesOpen(extractReminderDeadlines(withPersonalDocDatesWhileOpen(caseDoc), userTz), switches)) {
        addDeadline(d.date, d.type, d.type, d.requestForm, d.adName, d.requestNotice);
      }

      // The person's own to-dos, in the same window, where they allow it.
      if (savedFactUseFor(user, "todoReminders")) {
        const today = getTodayInTimezone(userTz);
        for (const { day, words } of todosByDay(caseDoc)) {
          if (day < pastDateStr || day > futureDateStr) continue;
          deadlines.push({
            caseId: caseDoc._id,
            employerName: caseDoc.employerName,
            beneficiaryIdentifier: caseDoc.beneficiaryIdentifier ?? "",
            ...givenNameOf(caseDoc),
            deadlineType: TODO_TYPE,
            todo: words,
            deadlineDate: day,
            daysUntil: daysBetween(today, day),
          });
        }
      }
    }

    // Sort by deadline date
    deadlines.sort((a, b) => a.deadlineDate.localeCompare(b.deadlineDate));

    return deadlines;
  },
});

/**
 * Get cases updated in the last 7 days for the weekly digest.
 */
export const getRecentlyUpdatedCases = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }): Promise<RawCaseUpdateData[]> => {
    const sevenDaysAgo = Date.now() - 7 * MS_PER_DAY;

    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .filter((q) =>
        q.and(
          q.eq(q.field("deletedAt"), undefined),
          q.gt(q.field("updatedAt"), sevenDaysAgo),
          q.neq(q.field("isSample"), true)
        )
      )
      .collect();

    return cases.map((c) => ({
      caseId: c._id,
      employerName: c.employerName,
      beneficiaryIdentifier: c.beneficiaryIdentifier ?? "",
      ...givenNameOf(c),
      caseStatus: c.caseStatus,
      ...((p) => ({ progressStatus: p.progressStatus, underAudit: p.underAudit }))(shownProgress(c, easternDay())),
      petitionForm: petitionFormOf(c),
      updatedAt: c.updatedAt,
    }));
  },
});

/** The most cases read for one person's roads: a person waiting on their own green card keeps a handful. */
const DIGEST_ROAD_CASES_CAP = 100;

/**
 * The weekly email's roads for someone waiting on their own green card (convex/lib/digestRoads.ts), from their
 * undeleted cases. `today` is the Eastern day the email covers up to; `updatedCaseIds` are this week's updates
 * (getRecentlyUpdatedCases), the only cases whose moves are read.
 */
export const getDigestRoadsForUser = internalQuery({
  args: {
    userId: v.id("users"),
    today: v.string(),
    updatedCaseIds: v.array(v.id("cases")),
    posting: v.optional(inquiryPostingValidator),
    news: v.optional(v.array(v.object({ title: v.string(), type: v.string(), date: v.string(), url: v.string() }))),
    // The newest bulletin's Final Action chart, which decides each road's visa step (convex/lib/road/visaFinalAction.ts).
    finalAction: v.optional(finalActionValidator),
    // Where DOL is in its PERM and wage request lines (convex/lib/dolCheck.ts).
    dolLines: v.optional(dolLinesValidator),
  },
  handler: async (ctx, { userId, today, updatedCaseIds, posting, news, finalAction, dolLines }): Promise<DigestRoadRow[]> => {
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .take(DIGEST_ROAD_CASES_CAP);
    // The compact posting holds every field the inquiry rule reads (cutoffsFrom: published and each row's form,
    // subtype, office, label and request date).
    return digestRoadRowsOf(withFinalAction(cases, parseJsonObject(finalAction)), new Set<string>(updatedCaseIds), today, (posting ?? null) as UscisPosted | null, news ?? [], {
      roadDays: roadDaysFor(await ctx.db.get("users", userId)),
      dolLines,
    });
  },
});

/**
 * The Monday email's rows for the cases a firm shared with this account and it accepted, each read as its shared page
 * reads it (clientCaseView). None while SHARED_DATES_OPEN is off.
 */
export const getSharedRoadsForUser = internalQuery({
  args: {
    userId: v.id("users"),
    today: v.string(),
    posting: v.optional(inquiryPostingValidator),
    news: v.optional(v.array(v.object({ title: v.string(), type: v.string(), date: v.string(), url: v.string() }))),
    dolLines: v.optional(dolLinesValidator),
  },
  handler: async (ctx, { userId, today, posting, news, dolLines }): Promise<DigestRoadRow[]> =>
    sharedRoadRowsOf(
      (await casesSharedIn(ctx, userId)).map(({ row, caseDoc }) => ({
        case: clientCaseView(caseDoc),
        title: caseTitle({ employerName: caseDoc.employerName, caseNumber: caseDoc.caseNumber }),
        sharedBy: row.sharedBy,
        href: sharedCasePath(row._id),
      })),
      today,
      (posting ?? null) as UscisPosted | null,
      news ?? [],
      dolLines ?? null,
    ),
});

/**
 * Get count of active cases for a user.
 */
export const getActiveCaseCountForUser = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }): Promise<number> => countLiveCases(ctx, userId),
});

/**
 * Get unread notification count for a specific user (helper for weekly digest).
 */
export const getUnreadCountForUser = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }): Promise<number> => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_user_and_unread", (q) =>
        q.eq("userId", userId).eq("isRead", false)
      )
      .take(UNREAD_COUNT_CAP);

    return unread.length;
  },
});

// ============================================================================
// ACCOUNT DELETION
// ============================================================================

/**
 * Permanently delete a user account after grace period has expired.
 *
 * This is scheduled by requestAccountDeletion to run after 30 days.
 * Deletes all user data:
 * - All cases and related data
 * - All notifications
 * - User profile
 * - Auth sessions and accounts
 * - User record
 *
 * IMPORTANT: This is irreversible. Only called by scheduler after grace period.
 */
export const permanentlyDeleteAccount = internalMutation({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }): Promise<{ success: boolean; message: string }> => {
    // First verify the user still has deletedAt set and grace period has passed
    const user = await ctx.db.get(userId);
    if (!user) {
      return { success: false, message: "User not found" };
    }

    // If deletedAt is not set, user cancelled deletion
    if (!user.deletedAt) {
      return { success: false, message: "Deletion was cancelled" };
    }

    // If deletedAt is in the future, grace period hasn't passed yet
    if (user.deletedAt > Date.now()) {
      return { success: false, message: "Grace period has not expired" };
    }

    await purgeAllUserData(ctx, userId);

    return {
      success: true,
      message: `Account ${userId} permanently deleted`,
    };
  },
});

// accountDeletion.processExpiredDeletions, which the cron runs, reads
// getUsersWithExpiredDeletions below, and its per-user purge runs
// permanentlyDeleteAccount above.


/**
 * Get users whose deletion grace period has expired.
 */
export const getUsersWithExpiredDeletions = internalQuery({
  args: {},
  handler: async (ctx): Promise<Id<"users">[]> => {
    const now = Date.now();

    // Find users where deletedAt is set and in the past
    const users = await ctx.db
      .query("users")
      .withIndex("by_deleted_at")
      .filter((q) =>
        q.and(
          q.neq(q.field("deletedAt"), undefined),
          q.lt(q.field("deletedAt"), now)
        )
      )
      .take(DELETION_BATCH);

    return users.map((u) => u._id);
  },
});

// ============================================================================
// RATE LIMIT CLEANUP
// ============================================================================

/**
 * Clean up old rate limit records.
 *
 * Runs hourly to remove rate limit entries older than 24 hours.
 * This prevents the rateLimits table from growing unbounded.
 *
 * Records are processed in batches of 100 to avoid timeouts.
 */
export const cleanupRateLimits = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ deleted: number }> => {
    const maxAgeMs = MS_PER_DAY; // 24 hours
    const cutoff = Date.now() - maxAgeMs;
    const BATCH_SIZE = 1000;

    // Find old rate limit records via the by_timestamp index. The previous
    // non-indexed `.filter()` scanned the whole table and was capped at 100/run,
    // so it couldn't keep up with high-volume auth traffic. The index range
    // (timestamp < cutoff) reads only the stale rows; a larger batch lets the
    // hourly cron drain accumulated rows in one pass.
    const oldRecords = await ctx.db
      .query("rateLimits")
      .withIndex("by_timestamp", (q) => q.lt("timestamp", cutoff))
      .take(BATCH_SIZE);

    // Delete them
    for (const record of oldRecords) {
      await ctx.db.delete(record._id);
    }

    if (oldRecords.length > 0) {
      log.info('Rate limit cleanup complete', { deleted: oldRecords.length });
    }

    return { deleted: oldRecords.length };
  },
});

// ============================================================================
// CONVERSATION TTL CLEANUP
// ============================================================================

/**
 * Delete AI conversations older than 90 days.
 *
 * Removes conversations (and their messages) where updatedAt is older than 90 days.
 * Processes in batches to avoid timeout. Returns count and hasMore for re-scheduling.
 *
 * SOC 2 C1 — Confidentiality: Limit retention of AI conversation data.
 */
export const cleanupExpiredConversations = internalMutation({
  args: {},
  handler: async (ctx): Promise<{ deleted: number; hasMore: boolean }> => {
    const RETENTION_DAYS = 90;
    const BATCH_SIZE = 50;
    const cutoff = Date.now() - RETENTION_DAYS * MS_PER_DAY;

    // Find conversations older than retention period
    const oldConversations = await ctx.db
      .query("conversations")
      .filter((q) => q.lt(q.field("updatedAt"), cutoff))
      .take(BATCH_SIZE + 1);

    const hasMore = oldConversations.length > BATCH_SIZE;
    const toProcess = oldConversations.slice(0, BATCH_SIZE);

    let deleted = 0;
    for (const conversation of toProcess) {
      // Delete all messages in this conversation
      const messages = await ctx.db
        .query("conversationMessages")
        .withIndex("by_conversation_id", (q) =>
          q.eq("conversationId", conversation._id)
        )
        .collect();

      for (const message of messages) {
        await ctx.db.delete(message._id);
      }

      // Cached tool answers hold the conversation's data too.
      const cached = await ctx.db
        .query("toolCache")
        .withIndex("by_conversation_tool_hash", (q) => q.eq("conversationId", conversation._id))
        // Bounded; anything past it expires on its own (toolCache by_expires).
        .take(2_000);
      for (const row of cached) {
        await ctx.db.delete(row._id);
      }

      // Delete the conversation itself
      await ctx.db.delete(conversation._id);
      deleted++;
    }

    if (deleted > 0) {
      log.info("Conversation TTL cleanup complete", { deleted, hasMore });
    }

    return { deleted, hasMore };
  },
});

// ============================================================================
// DEADLINE ENFORCEMENT (daily cron)
// ============================================================================

/**
 * Get users who have auto deadline enforcement enabled.
 * Returns only active, verified users with enforcement ON.
 */
export const getUsersForDeadlineEnforcement = internalQuery({
  args: {},
  handler: async (ctx): Promise<Array<{
    userId: Id<"users">;
    email: string;
    profile: Doc<"userProfiles">;
  }>> => {
    const profiles = await ctx.db
      .query("userProfiles")
      .filter((q) =>
        q.and(
          q.eq(q.field("deletedAt"), undefined),
          q.eq(q.field("autoDeadlineEnforcementEnabled"), true)
        )
      )
      .collect();

    const results: Array<{
      userId: Id<"users">;
      email: string;
      profile: Doc<"userProfiles">;
    }> = [];

    const verifiedUserIds = await getVerifiedUserIds(ctx);

    for (const profile of profiles) {
      const user = await ctx.db.get(profile.userId);
      if (user?.email && !user.deletedAt && verifiedUserIds.has(profile.userId)) {
        results.push({
          userId: profile.userId,
          email: user.email,
          profile,
        });
      }
    }

    return results;
  },
});

/**
 * Get all active (non-deleted, non-closed) cases for a user.
 * Used by the daily deadline enforcement cron.
 */
export const getActiveCasesForEnforcement = internalQuery({
  args: {
    userId: v.id("users"),
  },
  handler: async (ctx, { userId }) => {
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .collect();

    // The sample case is never closed for a missed deadline: it's demo data,
    // and closing it would mean a notification and an email about it.
    return cases.filter(
      (c) => c.deletedAt === undefined && c.caseStatus !== "closed" && c.isSample !== true
    );
  },
});

/**
 * Daily deadline enforcement cron job.
 *
 * Checks all active cases for users with enforcement enabled. Closes cases
 * with deadline violations, creates notifications, and sends emails.
 *
 * The login-triggered checkAndEnforceDeadlines mutation remains as a same-day
 * fallback — it naturally no-ops for already-closed cases.
 *
 * Per-user error isolation: one user failing does not block others.
 * Email staggering: 1s per email to stay under Resend rate limits.
 */
export const enforceDeadlinesForAllUsers = internalAction({
  args: {},
  handler: async (ctx): Promise<{ processed: number; closed: number; skipped: number }> => {
    // Accounts with auto-close off: their cases this run would close are told they can be closed, in the app only.
    await ctx.scheduler.runAfter(0, internal.deadlineEnforcement.noteClosableCases, {});

    const users = await ctx.runQuery(
      internal.scheduledJobs.getUsersForDeadlineEnforcement
    );

    let processed = 0;
    let closed = 0;
    let skipped = 0;
    let emailIndex = 0;

    for (const { userId, email, profile } of users) {
      let step = "initializing";
      try {
        step = "fetching active cases";
        const activeCases = await ctx.runQuery(
          internal.scheduledJobs.getActiveCasesForEnforcement,
          { userId }
        );

        const userTimezone = profile.timezone || DEFAULT_USER_TIMEZONE;
        const now = Date.now();

        step = "processing cases";
        for (const caseDoc of activeCases) {
          const caseData = mapCaseToEnforcementData(caseDoc);

          const violation = checkDeadlineViolations(caseData, undefined, userTimezone);
          if (!violation || violation.suggestedAction !== "close") continue;

          step = `closing case ${caseDoc._id}`;
          const title = titleForCase(generateClosureTitle(violation), caseDoc);
          const message = generateClosureMessage(
            violation,
            caseDoc.employerName,
            caseDoc.beneficiaryIdentifier ?? "",
            givenNameOf(caseDoc).roadName,
          );

          const notificationId = await ctx.runMutation(
            internal.deadlineEnforcement.closeCaseAndNotify,
            {
              caseId: caseDoc._id,
              userId,
              title,
              message,
              violationType: violation.type,
              closedAt: now,
            }
          );

          // Null means case was already closed (race with login enforcement) — skip email
          if (notificationId === null) continue;

          closed++;

          // Schedule email with isolated error handling (case closure already succeeded)
          try {
            const userPrefs = buildUserNotificationPrefs(profile);
            if (shouldSendEmail("auto_closure", "urgent", userPrefs)) {
              const delayMs = emailIndex * 1000;
              await ctx.scheduler.runAfter(
                delayMs,
                internal.notificationActions.sendAutoClosureEmail,
                {
                  notificationId,
                  to: email,
                  beneficiaryName: caseDoc.beneficiaryIdentifier ?? "",
                  ...givenNameOf(caseDoc),
                  companyName: caseDoc.employerName,
                  violationType: formatDeadlineType(
                    VIOLATION_TO_DEADLINE_TYPE[violation.type]
                  ),
                  reason: violation.reason,
                  closedAt: emailStamp(now),
                  caseId: caseDoc._id.toString(),
                  caseNumber: caseDoc.internalCaseNumber,
                }
              );
              emailIndex++;
            }
          } catch (emailError) {
            log.error("Failed to schedule auto-closure email", {
              resourceId: caseDoc._id,
              error: emailError instanceof Error ? emailError.message : String(emailError),
            });
            await recordError(ctx, "cron", "scheduledJobs.enforceDeadlinesForAllUsers.emailSchedule", emailError, {
              userId, resourceId: caseDoc._id.toString(),
            });
          }

          // The same push the sign-in path sends (deadlineEnforcement.ts). This run is the one that closes a case
          // for someone who isn't in the app, which is exactly who a push is for.
          try {
            if (profile.pushNotificationsEnabled) {
              await ctx.scheduler.runAfter(0, internal.pushNotifications.sendPushNotification, {
                userId,
                title,
                body: message,
                url: `/cases/${caseDoc._id}`,
                tag: `auto-closure-${caseDoc._id}`,
              });
            }
          } catch (pushError) {
            log.error("Failed to schedule auto-closure push", {
              resourceId: caseDoc._id,
              error: pushError instanceof Error ? pushError.message : String(pushError),
            });
            await recordError(ctx, "cron", "scheduledJobs.enforceDeadlinesForAllUsers.pushSchedule", pushError, {
              userId, resourceId: caseDoc._id.toString(),
            });
          }
        }

        processed++;
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        log.error("Deadline enforcement failed for user", {
          resourceId: userId,
          step,
          error: errorMessage,
        });
        await recordError(
          ctx,
          "cron",
          "scheduledJobs.enforceDeadlinesForAllUsers",
          error,
          { userId, extra: step }
        );
        skipped++;
      }
    }

    if (closed > 0 || skipped > 0) {
      log.info("Deadline enforcement cron complete", { processed, closed, skipped });
    }
    return { processed, closed, skipped };
  },
});
