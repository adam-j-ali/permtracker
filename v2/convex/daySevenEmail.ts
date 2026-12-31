/**
 * The day-7 email: one email to each account on the Eastern day a week after it was made, written around the
 * person's own case and ending with one question, answered by reply (a person reads every reply). The words are
 * convex/lib/daySeven.ts; the template is src/emails/DaySevenCheckIn.tsx.
 *
 * Who gets it, checked when it's claimed:
 * - an account made on today's sign-up day (`signupDayFor`), and only then: a run on any other day finds other
 *   accounts, so nobody gets it on day 6 or day 8, and the accounts made before this shipped whose seventh day had
 *   already passed never get it (no backlog);
 * - with a proved address, not deleted or suspended, with email switched on in Settings (the master switch);
 * - not already sent: `userProfiles.daySevenEmailSentAt` is set in the same transaction that schedules the send, so
 *   a second run never mails it twice;
 * - only while DAY_SEVEN_EMAIL is "on" (its Privacy Policy line goes live first).
 *
 * Its pool (BUDGETS.daySeven, the ledger in convex/caseAlerts.ts) is charged before the send is scheduled. A spent
 * pool sends nothing, leaves the account unmarked and counts the refusal for the admin panel; the seventh day passes
 * and the account goes without, which beats mailing it late.
 *
 * Replies go to the support address, where they're stored and answered by `supportEmail:replyToEmail`.
 *
 * @module convex/daySevenEmail
 */
import { v, type Infer } from "convex/values";
import { finalActionValidator, readFinalActionJson } from "./lib/road/finalActionRead";
import { withFinalAction } from "./lib/road/visaFinalAction";
import { dolLinesValidator, readDolLines, type DolLines } from "./lib/dolCheck";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { BUDGETS, noteRefusal, windowFor } from "./lib/alertBudgets";
import { sideOf } from "./lib/audience";
import { isEmailVerified } from "./lib/auth";
import { daySevenContent, daySevenSubject, signupDayFor, type DaySevenContent } from "./lib/daySeven";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { savingEmail } from "./lib/emailAllowance";
import { recordError } from "./lib/errorRecording";
import { productUpdatesOff } from "./lib/productUpdates";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { NOTIFICATION_SETTINGS_PATH } from "./lib/mailKinds";
import { buildUserNotificationPrefs, shouldSendEmail } from "./lib/notificationHelpers";
import { emailedDeadlineSwitches } from "./lib/switchedDeadlines";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { replyGreetingName } from "./lib/replyName";
import { isUserSuspended } from "./lib/suspension";
import { easternDay, MS_PER_DAY } from "./lib/time";
import { WHATS_NEW_CLEAR_DAYS } from "./lib/whatsNew";
import { htmlAndText } from "./lib/emailRender";
import { roadTrackValidator } from "./lib/roadTrack";
import { DaySevenCheckIn } from "../src/emails/DaySevenCheckIn";
import { parseJsonObject } from "./lib/readValues";

const log = createLogger("daySevenEmail");

/** Where a reply lands: stored and forwarded to a person, and answered through `supportEmail:replyToEmail`. */
const REPLY_TO = "support@permtracker.app";

/** Accounts one day's run reads: far above a day's sign-ups. */
const MADE_ON_CAP = 2000;

/** Cases read for one account: a person waiting keeps a handful, and the email names one road or a count. */
const CASES_READ = 200;

/** Gap between scheduled sends, under Resend's two a second. */
const STAGGER_MS = 1000;

const watchValidator = v.array(v.string());

/**
 * The email's words (convex/lib/daySeven.ts DaySevenContent), as the scheduled send carries them. The check-in note
 * (convex/checkInEmail.ts) carries the same words.
 */
export const contentValidator = v.object({
  side: v.union(v.literal("waiting"), v.literal("managing")),
  name: v.string(),
  body: v.union(
    v.object({
      kind: v.literal("road"),
      title: v.string(),
      step: v.union(v.string(), v.null()),
      track: v.optional(roadTrackValidator),
      normal: v.union(v.string(), v.null()),
      place: v.optional(v.string()),
      watch: watchValidator,
      href: v.string(),
    }),
    v.object({
      kind: v.literal("cases"),
      count: v.number(),
      next: v.union(v.null(), v.object({ what: v.string(), caseName: v.string(), day: v.string(), href: v.string() })),
      watch: watchValidator,
    }),
    v.object({ kind: v.literal("none") }),
  ),
});

// The validator and the words' type are one shape: a field added to either fails the typecheck here.
type Exact = DaySevenContent extends Infer<typeof contentValidator>
  ? Infer<typeof contentValidator> extends DaySevenContent
    ? true
    : never
  : never;
const _exact: Exact = true;
void _exact;

/**
 * The accounts made on one Eastern day. Read by creation time with a day's margin on each side (an Eastern day runs
 * from 4 or 5 AM UTC to the same hour the next day), then by the Eastern day itself.
 */
export const madeOn = internalQuery({
  args: { day: v.string() },
  returns: v.array(v.id("users")),
  handler: async (ctx, { day }) => {
    const from = Date.parse(`${day}T00:00:00Z`) - MS_PER_DAY;
    const to = from + 3 * MS_PER_DAY;
    const out: Id<"users">[] = [];
    for await (const u of ctx.db
      .query("users")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to))) {
      if (easternDay(u._creationTime) !== day) continue;
      out.push(u._id);
      if (out.length >= MADE_ON_CAP) break;
    }
    return out;
  },
});

/**
 * The note's words for one account, from its own cases and its own switches (convex/lib/daySeven.ts). The day-7 note
 * and the check-in (convex/checkInEmail.ts) both read them here.
 */
export async function noteContentFor(
  ctx: QueryCtx,
  user: Doc<"users">,
  email: string,
  profile: Doc<"userProfiles">,
  today: string,
  finalAction: string | null = null,
  dolLines: DolLines | null = null,
): Promise<DaySevenContent | null> {
  const cases = await ctx.db
    .query("cases")
    .withIndex("by_user_and_deleted", (q) => q.eq("userId", user._id).eq("deletedAt", undefined))
    .take(CASES_READ);
  const prefs = buildUserNotificationPrefs(profile);
  return daySevenContent({
    side: sideOf(profile),
    name: replyGreetingName(profile.fullName || user.name, email),
    // The visa step read from the newest Final Action chart (convex/lib/road/visaFinalAction.ts); unread, it stays open.
    cases: withFinalAction(cases, parseJsonObject(finalAction)),
    prefs: {
      watchSavedCases: profile.watchSavedCases !== false,
      // The rule a saved case's change follows (convex/lib/caseChangeNotice.ts).
      statusEmails: shouldSendEmail("status_change", "normal", prefs),
      deadlineReminders: prefs.emailDeadlineReminders,
      // The Monday summary goes every week only while email isn't scarce (convex/lib/emailAllowance.ts).
      mondayEveryWeek: profile.emailWeeklyDigest !== false && !savingEmail(),
    },
    switches: emailedDeadlineSwitches(user, profile),
    dolLines,
    today,
    timezone: profile.timezone,
  });
}

/**
 * Claim one account's email: every rule above, the words from its own cases, the pool charged, the account marked
 * and the send scheduled, all in one transaction.
 */
export const claimFor = internalMutation({
  args: { userId: v.id("users"), today: v.string(), delayMs: v.number(), catchUp: v.optional(v.boolean()), finalAction: v.optional(finalActionValidator), dolLines: v.optional(dolLinesValidator) },
  returns: v.union(v.literal("scheduled"), v.literal("skipped"), v.literal("refused")),
  handler: async (ctx, { userId, today, delayMs, catchUp, finalAction, dolLines }) => {
    const user = await ctx.db.get(userId);
    if (!user?.email || user.deletedAt !== undefined) return "skipped";
    // The day-7 note on the seventh day; the catch-up note only for a waiting account made before CATCH_UP_MADE_BEFORE.
    const made = easternDay(user._creationTime);
    if (catchUp ? made >= CATCH_UP_MADE_BEFORE : made !== signupDayFor(today)) return "skipped";
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    if (!profile || profile.deletedAt !== undefined) return "skipped";
    if (catchUp && (sideOf(profile) !== "waiting" || profile.lastCheckInAt !== undefined || whatsNewLately(profile))) return "skipped";
    if (profile.daySevenEmailSentAt !== undefined) return "skipped";
    if (profile.emailNotificationsEnabled !== true) return "skipped";
    if (isUserSuspended(profile)) return "skipped";
    if (!(await isEmailVerified(ctx, userId))) return "skipped";

    const content = await noteContentFor(ctx, user, user.email, profile, today, finalAction ?? null, dolLines ?? null);
    if (!content) return "skipped";

    const pool = await checkAndRecordRateLimit(ctx, "all", BUDGETS.daySeven.key, windowFor("daySeven"));
    if (!pool.allowed) {
      await noteRefusal(ctx, "daySeven");
      return "refused";
    }
    await ctx.db.patch(profile._id, { daySevenEmailSentAt: Date.now() });
    await ctx.scheduler.runAfter(delayMs, internal.daySevenEmail.send, { to: user.email, content });
    return "scheduled";
  },
});

/**
 * The one catch-up note (approved Dec 14 2026): the same note, by the same builder and from the same pool, once to each
 * waiting-side account made before the day-7 email went live, whose seventh day had already passed. Accounts made from
 * Dec 7 on get the day-7 note itself. Tuesday to Friday only, never on the Monday summary's day, newest accounts first,
 * at most CATCH_UP_PER_DAY a day; the marker the day-7 note sets means nobody gets either twice.
 */
const CATCH_UP_MADE_BEFORE = "2026-12-07";
const CATCH_UP_PER_DAY = 40;
/** Users read per run, newest first from the cutoff: enough to pass the ones already sent and the case managers. */
const CATCH_UP_SCAN = 4000;
/** After this day the catch-up has nobody left to reach and the run does nothing. */
const CATCH_UP_UNTIL = "2027-02-26";

/**
 * Whether the one catch-up note is still owed to an account: a waiting-side account made before the day-7 email went
 * live, with no day-7 note yet, while the catch-up still runs. The check-in note (convex/checkInEmail.ts) waits for it,
 * and the catch-up skips an account that already had a check-in, so nobody gets the two notes days apart.
 */
export function catchUpOwed(
  madeAt: number,
  profile: Parameters<typeof sideOf>[0] & { daySevenEmailSentAt?: number },
  today: string,
): boolean {
  if (!profile || today > CATCH_UP_UNTIL || easternDay(madeAt) >= CATCH_UP_MADE_BEFORE) return false;
  return profile.daySevenEmailSentAt === undefined && sideOf(profile) === "waiting";
}

/** The what's-new email (convex/whatsNewEmail.ts) went within the week: the catch-up waits for a later day. */
const whatsNewLately = (p: { whatsNewSentAt?: number }): boolean => (p.whatsNewSentAt ?? 0) > Date.now() - WHATS_NEW_CLEAR_DAYS * MS_PER_DAY;

export const catchUpCandidates = internalQuery({
  args: {},
  returns: v.array(v.id("users")),
  handler: async (ctx) => {
    const before = Date.parse(`${CATCH_UP_MADE_BEFORE}T12:00:00Z`) + MS_PER_DAY;
    const out: Id<"users">[] = [];
    let scanned = 0;
    for await (const u of ctx.db.query("users").withIndex("by_creation_time", (q) => q.lt("_creationTime", before)).order("desc")) {
      if (++scanned > CATCH_UP_SCAN || out.length >= CATCH_UP_PER_DAY * 2) break;
      if (!u.email || u.deletedAt !== undefined || easternDay(u._creationTime) >= CATCH_UP_MADE_BEFORE) continue;
      const p = await ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", u._id))
        .first();
      if (!p || p.daySevenEmailSentAt !== undefined || p.lastCheckInAt !== undefined || whatsNewLately(p) || sideOf(p) !== "waiting") continue;
      out.push(u._id);
    }
    return out;
  },
});

/** Tuesday to Friday (convex/crons.ts): the day's share of the catch-up notes, each claimed in its own transaction. */
export const runDaySevenCatchUp = internalAction({
  args: {},
  returns: v.object({ scheduled: v.number(), skipped: v.number(), refused: v.number() }),
  handler: async (ctx) => {
    const none = { scheduled: 0, skipped: 0, refused: 0 };
    const today = easternDay();
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
    if (!daySevenOn() || weekday < 2 || weekday > 5 || today > CATCH_UP_UNTIL) return none;
    const ids = await ctx.runQuery(internal.daySevenEmail.catchUpCandidates, {});
    const finalAction = (await readFinalActionJson()) ?? undefined;
    const dolLines = await readDolLines(today);
    let { scheduled, skipped, refused } = none;
    for (const userId of ids) {
      if (scheduled >= CATCH_UP_PER_DAY || refused > 0) break;
      try {
        const r = await ctx.runMutation(internal.daySevenEmail.claimFor, { userId, today, delayMs: scheduled * STAGGER_MS, catchUp: true, finalAction, dolLines });
        if (r === "scheduled") scheduled += 1;
        else if (r === "refused") refused += 1;
        else skipped += 1;
      } catch (error) {
        skipped += 1;
        await recordError(ctx, "cron", "daySevenEmail.runDaySevenCatchUp", error, { userId });
      }
    }
    log.info("Day-7 catch-up done", { today, scheduled, skipped, refused });
    return { scheduled, skipped, refused };
  },
});

/** Render and send one claimed email. The account was marked when it was claimed, so a failure is recorded, not retried. */
export const send = internalAction({
  args: { to: v.string(), content: contentValidator },
  returns: v.null(),
  handler: async (ctx, { to, content }) => {
    const active = await ctx.runQuery(internal.notifications.isUserActiveByEmail, { email: to });
    if (!active) {
      log.info("Skipping the day-7 email: the account is gone or unproved");
      return null;
    }
    // The Privacy Policy files this note among product updates, so an address that turned them off never gets it.
    if (await productUpdatesOff(to)) {
      log.info("Skipping the day-7 email: product updates are off for this address");
      return null;
    }
    const baseUrl = process.env.APP_URL || SITE_URL;
    const { html, text } = await htmlAndText(DaySevenCheckIn({ content, baseUrl, settingsUrl: `${baseUrl}${NOTIFICATION_SETTINGS_PATH}` }));
    const { error } = await sendOrQueue(ctx, "day-seven", getResend(), {
      from: FROM_EMAIL,
      to: [to],
      replyTo: REPLY_TO,
      subject: daySevenSubject(content),
      html,
      text,
    });
    if (error) {
      log.error("The day-7 email failed", { error: error.message });
      await recordError(ctx, "action", "daySevenEmail.send", new Error(error.message));
    }
    return null;
  },
});

/** Daily (convex/crons.ts): the accounts whose seventh day is today, each claimed in its own transaction. */
/** The day-7 email's switch: on only once its Privacy Policy line is live. */
export function daySevenOn(): boolean {
  return process.env.DAY_SEVEN_EMAIL === "on";
}

export const runDaySevenCheck = internalAction({
  args: {},
  returns: v.object({ scheduled: v.number(), skipped: v.number(), refused: v.number() }),
  handler: async (ctx) => {
    // Off until its Privacy Policy line is live (a line ships with its feature, never after it): DAY_SEVEN_EMAIL=on.
    if (!daySevenOn()) {
      log.info("Day-7 check off", {});
      return { scheduled: 0, skipped: 0, refused: 0 };
    }
    const today = easternDay();
    const ids = await ctx.runQuery(internal.daySevenEmail.madeOn, { day: signupDayFor(today) });
    const finalAction = (await readFinalActionJson()) ?? undefined;
    const dolLines = await readDolLines(today);
    let scheduled = 0;
    let skipped = 0;
    let refused = 0;
    for (const userId of ids) {
      try {
        const r = await ctx.runMutation(internal.daySevenEmail.claimFor, { userId, today, delayMs: scheduled * STAGGER_MS, finalAction, dolLines });
        if (r === "scheduled") scheduled += 1;
        else if (r === "refused") refused += 1;
        else skipped += 1;
      } catch (error) {
        skipped += 1;
        await recordError(ctx, "cron", "daySevenEmail.runDaySevenCheck", error, { userId });
      }
    }
    log.info("Day-7 check done", { today, scheduled, skipped, refused });
    return { scheduled, skipped, refused };
  },
});
