/**
 * Per-case status alerts.
 *
 * `dolQueueAlerts` answers a COHORT question, "has DOL reached my filing
 * month", and fires once. This answers the question a waiting applicant
 * actually asks, "did anything happen to MINE", and it can answer it because
 * `perm_case_status` holds 412,865 cases including the 97,657 that are still
 * pending, which DOL's own disclosure files cannot express at all.
 *
 * ## Three programs, one machine
 *
 * DOL's batch status endpoint serves every FLAG program from one serial
 * counter, so the same subscription works for a PERM (`G-`, `A-`), the
 * prevailing wage request that precedes it (`P-`) and a labor condition
 * application (`I-200-`, `I-203-`). Each lives in its OWN table, because the
 * PERM tables feed the queue census, the review stages and the RFI funnel and
 * every one of those assumes a PERM status vocabulary.
 *
 * Nothing here duplicates a status vocabulary to cope with that. The program
 * comes from the case number (`src/lib/flagCaseNumber.ts`), the table comes
 * from the program, and whether a case is CLOSED comes from that table's own
 * `is_final` column, so a status word this file has never heard of still
 * retires the subscription correctly. What IS program-aware is the copy: the
 * noun in the subject line, the plain-English gloss (PERM-only, because those
 * sentences cite PERM regulations and one of them would be actively wrong on
 * an LCA), the RFI funnel (measured over PERM cases) and which status counts
 * as landing well.
 *
 * ## The change detector
 *
 * Two halves, and they do different jobs.
 *
 * `scripts/ingest_case_status_direct.py`, `scripts/check_watched_cases.py` and
 * `scripts/ingest_pwd_status_direct.py` write `perm_case_events` (and their
 * programs' event tables) on every refresh by
 * comparing DOL's answer against the rows it is about to overwrite. That
 * is the durable, public record of transitions, and it exists because
 * `INSERT OR REPLACE` destroys the previous status; without it "what did this
 * status resolve to" is unanswerable from our own data forever.
 *
 * `caseStatusAlerts.lastSeenStatus` is the PER-SUBSCRIBER detector, and it is
 * the one this module reads. The question here is not "has the case moved" but
 * "has it moved since THIS subscriber last heard from us", and only a stamp on
 * their own row can answer that. Someone who subscribes the day after a
 * transition must not be mailed about it.
 *
 * The comparison is an explicit inequality between two DEFINED values. A
 * truthiness check would fire on every row on every sweep, which is the exact
 * bug `confirmByToken` in the sibling module already shipped once.
 *
 * ## The first observation is silent, on purpose
 *
 * When a subscription has no `lastSeenStatus` (the case was not in the mirror
 * when they confirmed), the first sighting SETS the stamp and sends nothing.
 * Our first sight of a case cannot distinguish "it just arrived" from "it has
 * been in this status for eight months and we only started watching now", and
 * mailing the second as though it were the first is a false alarm. A false
 * alarm is how an alert product loses somebody permanently.
 *
 * ## Sending discipline
 *
 * Every send goes through `sendEmailWithRetry`, never `resend.emails.send()`.
 * The SDK returns `{ data: null, error }` for a 429, a 422 and a network
 * failure alike, so a bare try/catch has a catch block that is dead code for
 * every realistic failure, and the line after the send runs as though it
 * worked. Here that would stamp `lastSeenStatus` forward and destroy the alert
 * permanently, because the transition would then look like old news. The
 * blocklist is also enforced inside that helper and nowhere else.
 *
 * ## The budget, with its arithmetic
 *
 * Resend's free plan allows 100 emails a day (sent and received together,
 * counted over a UTC calendar day) and 3,000 a month. That 100 is SHARED with
 * sign-in and reset codes, which lock a person out when they don't arrive.
 *
 * It is guarded ONCE, by what was actually sent: list mail
 * stops at 85 of Resend's 100 (LIST_CEILING in convex/lib/emailLimits.ts), and every send
 * but a sign-in code goes through `sendOrQueue`, which checks that count
 * first and keeps anything it can't send in the retry queue
 * (convex/emailLedger.ts). Fixed shares that must add up under 100 turn real
 * people away from a full pool while the account itself has room.
 *
 * The per-kind pools remain, as bounds against abuse of one form:
 *
 *   queue-alert confirmations      40/day   (convex/queueAlerts.ts)
 *   case-alert confirmations       60/day   (below, ALL THREE programs)
 *   case alerts                    60/day   (below, ALL THREE programs)
 *   bulletin-alert confirmations   30/day   (convex/bulletinAlerts.ts)
 *   bulletin alerts                40/day   (convex/bulletinAlerts.ts)
 *   preference-center links        20/day   (convex/emailPrefs.ts)
 *   digest confirmations           20/day   (convex/digestSignup.ts)
 *   firm-page claim emails         10/day   (convex/firmClaims.ts)
 *   webhook pause notices          20/day   (convex/webhookDelivery.ts)
 *   support mail forwards          30/day   (convex/supportEmail.ts)
 *   possible PERM matches          20/day   (convex/pipelineMatches.ts)
 *   policy change notices          20/day   (convex/policyConsent.ts, run by hand)
 *   second-person reminder invitations   20/day   (convex/reminderRecipients.ts, 5 per account)
 *   second-person deadline reminders     40/day   (convex/reminderRecipients.ts)
 *   client case invitations        30/day   (convex/clientCaseLinks.ts, 10 per account)
 *   requests to clients            40/day   (convex/clientAsks.ts, one a day for a shared case)
 *   team invitations               20/day   (convex/team.ts, 15 per account)
 *   USCIS receipt confirmations    30/day   (convex/uscisAlerts.ts, the tracking beta)
 *   USCIS receipt alerts           60/day   (convex/uscisAlerts.ts; a spent pool waits, never drops)
 *   day-7 emails                   60/day   (convex/daySevenEmail.ts, once per account, a week after sign-up)
 *   check-in notes                 80/day   (convex/checkInEmail.ts, every 60 days per active account; 40 a run, Tue-Thu)
 *   what's-new emails              10/day   (convex/whatsNewEmail.ts, once per older account, run by hand; a spent pool waits)
 *   premium processing reminders   30/day   (convex/premiumReminders.ts, one per case per event: USCIS's day, a refund owed)
 *   inquiry reminders              40/day   (convex/inquiryReminders.ts, one per account a day; each step told once)
 *   filing month confirmations     30/day   (convex/monthAlerts.ts; a consulate's month too)
 *   filing month alerts            60/day   (convex/monthAlerts.ts; one per follow, a spent pool waits for the next load)
 *   consulate month alerts         60/day   (convex/monthAlerts.ts; one per follow, a spent pool waits for the next day's send)
 *   posted time confirmations      30/day   (convex/postedAlerts.ts, visa wait follows too)
 *   posted time alerts             60/day   (convex/postedAlerts.ts, visa waits too; one per address a day, a spent pool waits)
 *   policy alert confirmations     30/day   (convex/policyAlerts.ts)
 *   policy alerts                  60/day   (convex/policyAlerts.ts; one per address a day, a spent pool waits for the next run)
 *   reminders to confirm           30/day   (convex/confirmReminder.ts; one per address, the day after, never a second)
 *   sign-in and reset codes        80/day   (convex/authMail.ts)
 *
 * They add up to more than 100 on purpose: the day's real count decides, and a
 * confirmation either limit holds back waits in convex/confirmationQueue.ts
 * instead of being refused. Codes keep the last 15 of every day because list
 * mail stops at 85; per address, 5 codes an hour. And mail anyone can set off
 * (the confirmations and links above, the contact form, support forwards)
 * stops at 70 (PUBLIC_CEILING), so alerts always have the 15 between.
 *
 * Every pool is GLOBAL, keyed on the literal string "all". That is the only
 * kind of limit that cannot be rotated around: a per-address cooldown does
 * nothing against an attacker cycling fresh addresses, and a per-IP limit does
 * nothing against a proxy pool. The prevailing wage and LCA programs and
 * employer follows share the case pools, and the news of an employer's open
 * jobs (convex/jobFollows.ts) leaves half of its pool to the rest. Every limit above lives once in
 * convex/lib/alertBudgets.ts, which the senders enforce and the admin panel
 * reports, and a test holds that table to this one. Every ALERT (not
 * confirmation) leaves through `deliverAlert` (convex/lib/alertDelivery.ts): a
 * case's status change goes at once (IMMEDIATE_KINDS), and everything else
 * waits so one person gets at most one bundled alert email a day.
 *
 * An account's own saved-case mail (convex/notificationActions.ts) has no pool: a status change, an auto-closure, and
 * a client's suggested dates, which go at most once a day for a shared case.
 *
 * Browser notifications claim no line above: a push spends no email. A
 * receipt's (convex/uscisPushAlerts.ts), a receipt block's
 * (convex/blockPushAlerts.ts), DOL's queue reaching a month
 * (convex/queuePushAlerts.ts) and an employer's moves
 * (convex/employerPushAlerts.ts) leave through one sender
 * (convex/alertPushSend.ts and convex/lib/pushDelivery.ts), and their own
 * bounds sit in PUSH_BUDGETS:
 *
 *   new receipt notifications      1000 a day, across every browser
 *   new block notifications        1000 a day, across every browser
 *   new queue notifications        1000 a day, across every browser
 *   new employer notifications     1000 a day, across every browser
 *
 * Telegram messages claim no line above either: they spend no email. Every
 * one, an alert or the bot's reply in a chat (convex/telegramAlerts.ts),
 * leaves through one sender (convex/telegramSend.ts and
 * convex/lib/telegramDelivery.ts) and is charged before it goes against
 * TELEGRAM_BUDGETS, which bound Telegram's own limits and a stranger writing
 * to the bot:
 *
 *   Telegram messages              2000 a day, across every chat
 *   new Telegram links             1000 a day, across every connection
 *   Telegram evening messages      1000 a day, apart from the alerts' 2000
 *   Telegram figures on request    500 a day, apart from the evening's 1000
 *                                  (and 6 an hour for one chat)
 *   Telegram lookups               500 a day, apart from every pool above
 *                                  (and 12 an hour for one chat)
 *
 * The weekly digest (convex/newsletter.ts) has its own cap,
 * NEWSLETTER_DAILY_CAP (default 30), and goes through `sendOrQueue` like the
 * rest, so on a heavy day the digests past 85 wait for the next UTC day.
 *
 * @module convex/caseAlerts
 */

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  type MutationCtx,
} from "./_generated/server";
import { getCurrentUserId, isEmailVerified } from "./lib/auth";
import { ownProvedAccount, startTicked, startedReply, type SignUpReply } from "./lib/ownAddress";
import { ratingLink, ratingsOn } from "./alertRatings";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { ReactElement } from "react";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { SITE_URL, actionUrl } from "./lib/links";
import { prefsLink } from "./lib/prefsLink";
import { bulletinStartUrl } from "./lib/bulletinStartLink";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { awaitsNextStep } from "../src/lib/stepAfter";
import { formatAsOf } from "../src/lib/dolFormat";
import {
  canonicalStatus,
  showsRfiFunnel,
  statusMeaning,
} from "../src/lib/caseStatusVocabulary";
import {
  freshnessDatasetFor,
  isProgramApproval,
  normaliseFlagCaseNumber,
  programNoun,
  programNounWithArticle,
  programOf,
  statusTableFor,
  type FlagProgram,
} from "../src/lib/flagCaseNumber";
import { caseStatusTint, prettyStatus } from "../src/lib/statusTone";
import {
  makeUnsubscribeToken,
  verifyUnsubscribeToken,
  type TokenPurpose,
} from "./lib/unsubscribeToken";
import { stopsReach } from "./lib/movedFrom";
import {
  one,
  placeholders,
  query,
  type Row,
  type Statement,
} from "./lib/publicMirror";
import { recordError } from "./lib/errorRecording";
import {
  checkAndRecordRateLimit,
  checkRateLimit,
  recordRateLimitAttempt,
} from "./lib/rateLimit";
import { stageNewsFor, stageNewsletterFor } from "./lib/newsConsent";
import { createLogger } from "./lib/logging";
import { deliverAlert, deliveredSince } from "./lib/alertDelivery";
import { alertUseOffer, offerText } from "./lib/alertUses";
import { dropQueued } from "./lib/alertOutboxStore";
import {
  CASE_ALERT_KEY,
  noteRefusal,
  windowFor,
  CONFIRMATION_COOLDOWN_MS,
  SUBSCRIBE_IP_LIMIT,
  SWEEP_RESUME_DELAY_MS,
} from "./lib/alertBudgets";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { formatInt } from "./lib/format";
import { scaled } from "./lib/emailAllowance";
import { MS_PER_HOUR, MS_PER_MINUTE, easternDay } from "./lib/time";
import { heldByCooldown, WATCH_AFTER_DECISION_MS, isLapse } from "./lib/caseWatchRules";
import { isPlausibleEmail } from "./lib/emailShape";
import {
  alsoLinksFor,
  boxText,
  filingDayOnRecord,
  stepsForEmail,
  nextStepsFor,
  nextStepsText,
  roadBox,
} from "./lib/alertNextSteps";
import { dayRecordMoved } from "./lib/caseDecisionDay";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import { caseChangeLines } from "./lib/alertChangeWords";
import { CASES_PER_ADDRESS, LIST_ENTRIES_MAX, uniqueCaseNumbers } from "../src/lib/caseList";

const log = createLogger("CaseAlerts");

/**
 * How many subscriptions one sweep READS from the mirror.
 *
 * Much larger than the send limit because reading is one bounded SQL query and
 * sending is a scarce shared resource. A sweep that read only as many rows as
 * it could mail would take a week to notice a change on the 200th subscriber.
 */
export const CHECK_BATCH_LIMIT = 300;
/** Gap between one batch of a pass and the next: the batch just read nothing the next one needs. */
const PASS_STEP_MS = 5_000;

/** How many alerts one sweep may send. See the budget arithmetic above. */
const alertBatchLimit = () => scaled(18);

/**
 * Global ceilings on alerts and on confirmation emails, across every
 * subscriber, per rolling day. Shared with employer alerts; see
 * convex/lib/alertBudgets.ts.
 */
const alertGlobalBudget = () => windowFor("caseAlert");

/** A send claim older than this is a sweep that died mid-send: recorded if its alert went, free again if not. */
export const ALERT_SEND_CLAIM_MS = 15 * MS_PER_MINUTE;

/**
 * How long a decided case stays watched, and a certification lapsing on its own clock: one rule for every channel
 * that watches a DOL case (convex/lib/caseWatchRules.ts). Every email carries the stop link.
 */
export { WATCH_AFTER_DECISION_MS, isLapse };

/**
 * How many cases one address may watch.
 *
 * A product limit AND a read bound, and the second is why it is not merely
 * generous. Both the cooldown check in `subscribe` and `forEmail` read every
 * row for an address through `by_email`; without a ceiling those are unbounded
 * `.collect()`s that one attacker can grow without limit by subscribing a
 * single address to arbitrarily many case numbers. A hundred is far more than
 * a household and still a small read; an attorney tracking a whole book of
 * cases belongs in the app, which has auth in front of it.
 */
export const MAX_CASES_PER_ADDRESS = CASES_PER_ADDRESS;

/**
 * One reply for every outcome on an existing address.
 *
 * Saying "you're already subscribed to that case" would turn this into an
 * oracle for checking whether a given person is waiting on a given case.
 */
const NEUTRAL_REPLY = "Check your inbox to confirm.";

/**
 * The Convex HTTP domain, which is where confirm and unsubscribe actually run.
 * A different host from the marketing site; conflating them produces 404s.
 */

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

/** Public link to one case on the lookup page. */
function casePageUrl(caseNumber: string): string {
  return `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
}

/**
 * The day DOL's record first showed this case's current status to our sweep, as an Eastern date, or null.
 *
 * It reads `fetched_at`, the millisecond stamp our own sweep writes when a case is first recorded and again only
 * when its status, employer or title changes: so it's the day the current status was first seen, and DOL's change
 * can't be later than it. It used to read `last_checked_at`, a retired third-party mirror's stamp that nothing has
 * written since Aug 27 2026, and every alert printed that mirror's July date (fixed Oct 24 2026).
 *
 * Returns null for a missing or unreadable stamp so the caller renders its own sentence rather than silently
 * omitting it: a missing date dropped from the copy reads as a fresh observation.
 */
function observedLabel(raw: string | number | null | undefined): string | null {
  const ms = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{12,14}$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isFinite(ms) || ms <= 0) return null;
  return formatAsOf(easternDay(ms));
}

/**
 * Case numbers bucketed by the program whose live status table holds them.
 *
 * Every read of a status table takes its name from `statusTableFor(program)`, never from a string a caller
 * typed: the name is interpolated into SQL and is safe to be, because it is one of four literals from a closed
 * map (`src/lib/flagCaseNumber.ts`), and a program added later cannot be half-wired.
 */
function groupByProgram(caseNumbers: string[]): Map<FlagProgram, string[]> {
  const out = new Map<FlagProgram, string[]>();
  for (const caseNumber of caseNumbers) {
    const program = programOf(caseNumber);
    const held = out.get(program);
    if (held) held.push(caseNumber);
    else out.set(program, [caseNumber]);
  }
  return out;
}

/**
 * Read the `is_final` column as a boolean.
 *
 * `Number(x) === 1`, not a truthiness test and not `num()`. libSQL can hand
 * an integer column back as the STRING "0" or "1" depending on the driver
 * path, and both of the obvious readings are wrong on one of those:
 * `Boolean("0")` is TRUE, so every case would retire the moment it was seen,
 * and `num("1")` is 0, so no case would ever retire and a decided case would
 * be read forever. `Number` handles the string and the integer identically,
 * and `Number(null)` is 0 rather than NaN-with-a-surprise. The read layer on
 * the web side carries the same guard, for the same reason.
 */
function isFinalFlag(value: string | number | null | undefined): boolean {
  return Number(value) === 1;
}

// ============================================================================
// Subscribe
// ============================================================================

/**
 * Register interest in one case number.
 *
 * Internal, not public. Its only caller is the HTTP action in convex/http.ts,
 * which owns the CORS allowlist and the field narrowing. As a public mutation
 * this would be a second entry point that skips both, and CORS is browser-side
 * only, so the Convex API stays callable directly.
 */
export const subscribe = internalMutation({
  args: {
    email: v.string(),
    caseNumber: v.string(),
    source: v.optional(v.string()),
    /**
     * The product-news checkbox on the form. Staged here rather than by a
     * follow-up mutation from the HTTP layer, and passed on to the
     * confirmation so the email can say so. See convex/emailPrefs.ts.
     */
    news: v.optional(v.boolean()),
    /** The weekly digest, staged the same way as news. */
    newsletter: v.optional(v.boolean()),
    /** Caller IP from the HTTP layer, or "unknown" when none is resolvable. */
    ip: v.optional(v.string()),
    /**
     * Set only by the confirmation queue's drain (convex/confirmationQueue.ts)
     * when it replays a request a full pool held back: the per-IP limit was
     * passed on the first call and the drain measured the account's room, so
     * both are skipped. Every per-address check still runs.
     */
    fromQueue: v.optional(v.boolean()),
    /** The signed-in account asking, when it asked by a door that carries no identity (lib/ownAddress.ts). */
    accountUserId: v.optional(v.id("users")),
  },
  returns: v.object({
    ok: v.boolean(),
    message: v.string(),
    /** True when it started at once: the account's own proved address, no email. */
    started: v.optional(v.boolean()),
    /** True only when a rate limit refused it, so the HTTP layer can answer
     *  429 for throttling and 400 for a malformed field. */
    throttled: v.optional(v.boolean()),
    /** True when a full pool queued it (convex/confirmationQueue.ts). */
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();

    // Shape checks first: they are free, and rejecting here costs an attacker a
    // request without costing us a rate-limit row.
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }
    // Shape-gated and classified in one step. The gate is the same
    // `normaliseCaseNumber` as before, so what may be stored as a key has not
    // widened; what is new is that the number now says which program's table
    // the sweep should read it out of.
    const parsed = normaliseFlagCaseNumber(args.caseNumber);
    if (!parsed) {
      return {
        ok: false,
        message:
          "That doesn't look like a DOL case number (G-, A-, P-, I-, H-, JO-A- or C-).",
      };
    }
    const caseNumber = parsed.caseNumber;

    // The owner of the inbox, signed in: the account's own watch, started now.
    const own = await ownProvedAccount(ctx, email, args.accountUserId);
    if (own) {
      const watched = await watchCaseForUser(ctx, own, caseNumber, args.source ?? "case-alert-form");
      if (!watched.ok) return { ok: false, message: watched.message };
      await startTicked(ctx, email, args, args.source);
      return startedReply(watched.message);
    }

    // Per-caller limit. Skipped for "unknown" rather than bucketing every
    // unresolvable caller together, which would let one script lock out all of
    // them at once.
    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(
        ctx,
        ip,
        "case_subscribe_ip",
        SUBSCRIBE_IP_LIMIT,
      );
      if (!perIp.allowed) {
        return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
      }
    }

    const existing = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email_case", (q) =>
        q.eq("email", email).eq("caseNumber", caseNumber),
      )
      .first();

    const now = Date.now();

    // The cooldown is per ADDRESS, not per (address, case): the thing it
    // protects is the recipient's inbox and the shared Resend quota, and both
    // are per address. Keyed per case, ten case numbers would buy ten
    // confirmation emails in the same minute to one person.
    // Bounded by MAX_CASES_PER_ADDRESS + 1: at the ceiling this sees every row
    // for the address, so the max below is exact rather than a sample, and one
    // extra row is what detects that the ceiling has been reached.
    const forThisAddress = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_CASES_PER_ADDRESS + 1);
    const lastSent = forThisAddress.reduce<number>(
      (acc, r) => Math.max(acc, r.lastConfirmationSentAt ?? 0),
      0,
    );
    if (lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS) {
      // No second email inside the ten minutes, and no lost request either.
      // Until Nov 14 2026 this branch returned and wrote nothing, so someone
      // typing five case numbers in a row kept the first and was told to check
      // their inbox for the rest. The request is held instead: staged like any
      // other, marked as owed a confirmation, and named by ONE follow-up email
      // when the ten minutes end (`followUpConfirmation`). A click on the first
      // email before then confirms it with the rest, as a click always has for
      // every case staged from the inbox. Same reply either way, so the
      // response can never be used to probe whether an address is on the list.
      const watched =
        existing !== null &&
        existing.pendingCaseNumber === undefined &&
        existing.confirmedAt !== undefined &&
        existing.unsubscribedAt === undefined &&
        existing.caseClosedAt === undefined;
      const alreadyHeld = existing !== null && existing.pendingCaseNumber !== undefined;
      const room = existing !== null || forThisAddress.length < MAX_CASES_PER_ADDRESS;
      if (!watched && !alreadyHeld && room) {
        // One follow-up per address: a row already owed one means it's scheduled.
        const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
        if (existing) {
          await ctx.db.patch(existing._id, { pendingCaseNumber: caseNumber, confirmationOwed: true });
        } else {
          await ctx.db.insert("caseStatusAlerts", {
            email,
            caseNumber,
            createdAt: now,
            source: args.source,
            pendingCaseNumber: caseNumber,
            confirmationOwed: true,
          });
        }
        if (!scheduled) {
          await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.caseAlerts.followUpConfirmation, {
            email,
          });
        }
      }
      return { ok: true, message: NEUTRAL_REPLY };
    }

    // Only a NEW row can push past the ceiling; re-staging an existing one
    // cannot. Same neutral reply as every other outcome on an existing address,
    // so the response is never an oracle for what an address is watching.
    if (!existing && forThisAddress.length >= MAX_CASES_PER_ADDRESS) {
      log.warn("address at the case ceiling; refusing a new subscription", {
        held: forThisAddress.length,
      });
      return { ok: true, message: NEUTRAL_REPLY };
    }

    // BEFORE THE WRITE, and the order matters. Charged after it, an exhausted
    // budget would still stamp `lastConfirmationSentAt` on the row while
    // sending nothing. The compensating `clearConfirmationCooldown` is only
    // reachable from inside `sendConfirmation`, which this branch returns
    // before scheduling, so the stamp would stand, and the caller's retry a
    // minute later would be swallowed by the ten-minute cooldown and answered
    // "check your inbox" for an email never sent.
    //
    // Still charged BELOW the cooldown and ceiling checks: both of those
    // return earlier and send nothing, so neither consumes the budget. A
    // mutation is one transaction, so a later throw rolls the recorded attempt
    // back with everything else.
    //
    // A full pool QUEUES the request (convex/confirmationQueue.ts): still
    // before the write, so the queued request leaves no row and no stamp.
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "caseConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "case",
          pool: "caseConfirm",
          email,
          args: replayArgs(args),
          resetInMs: budget.resetInMs,
        });
      }
    }

    if (existing) {
      // This endpoint is unauthenticated, so the caller has proved nothing
      // except that they can type an address. The request is STAGED and applied
      // only when someone with access to the inbox clicks confirm; writing
      // straight through would let anyone who knows an address resurrect an
      // opt-out they are entitled to keep.
      await ctx.db.patch(existing._id, {
        pendingCaseNumber: caseNumber,
        lastConfirmationSentAt: now,
      });
    } else {
      await ctx.db.insert("caseStatusAlerts", {
        email,
        caseNumber,
        createdAt: now,
        source: args.source,
        lastConfirmationSentAt: now,
        // Staged too, so confirming is what makes the row live. Without this an
        // unconfirmed row would already carry its final caseNumber and a
        // replayed confirm token could activate it.
        pendingCaseNumber: caseNumber,
      });
    }

    // Stage the product-news opt-in in THIS transaction, next to the schedule
    // call, so the row and the email that names it are one write. Doing it
    // from the HTTP layer after this mutation returned raced the send action,
    // which is why the flag is threaded rather than looked up. Reached only on
    // the accepted path, so neither a cooldown-absorbed request nor one
    // refused at the per-address case ceiling (both send nothing) can stage
    // news nobody was told about.
    const includesNews = args.news === true;
    if (includesNews) {
      await stageNewsFor(ctx, email, args.source);
    }
    const includesNewsletter = args.newsletter === true;
    if (includesNewsletter) {
      await stageNewsletterFor(ctx, email, args.source);
    }

    await ctx.scheduler.runAfter(0, internal.caseAlerts.sendConfirmation, {
      email,
      caseNumber,
      includesNews,
      includesNewsletter,
    });

    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/**
 * What a list request is told: how many case numbers were read, from the request alone. It never says how many
 * were new, held or already watched, which would tell a stranger what an address is watching.
 */
function listReply(read: number): string {
  const counted = `We read ${formatInt(read)} case ${read === 1 ? "number" : "numbers"}`;
  return read > MAX_CASES_PER_ADDRESS
    ? `${counted} and kept the first ${MAX_CASES_PER_ADDRESS}, the most one address can watch. ${NEUTRAL_REPLY}`
    : `${counted}. ${NEUTRAL_REPLY}`;
}

/**
 * A pasted list of cases for one address: one request, one confirmation email naming them all, one click.
 *
 * The same rules as `subscribe`, applied to the list as a whole. The caller's hourly allowance and the site's
 * confirmation pool are each charged ONCE, because one email goes out. Every number is read again here
 * (`uniqueCaseNumbers`); the form's own count is a courtesy. A case already watched is left alone, a list sent
 * inside the address's ten minutes is held for the one follow-up email (`followUpConfirmation`), and a full pool
 * queues the whole list as one request (convex/confirmationQueue.ts), before any row is written.
 */
export const subscribeList = internalMutation({
  args: {
    email: v.string(),
    caseNumbers: v.array(v.string()),
    source: v.optional(v.string()),
    news: v.optional(v.boolean()),
    newsletter: v.optional(v.boolean()),
    /** Caller IP from the HTTP layer, or "unknown" when none is resolvable. */
    ip: v.optional(v.string()),
    /** Set only by the confirmation queue's drain, as in `subscribe`. */
    fromQueue: v.optional(v.boolean()),
  },
  returns: v.object({
    ok: v.boolean(),
    message: v.string(),
    /** True when it started at once: the account's own proved address, no email. */
    started: v.optional(v.boolean()),
    throttled: v.optional(v.boolean()),
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();
    // Shape checks first, as in `subscribe`: free, and a refusal here costs no rate-limit row.
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }
    const read = uniqueCaseNumbers(args.caseNumbers.slice(0, LIST_ENTRIES_MAX));
    if (read.length === 0) {
      return {
        ok: false,
        message: "None of those look like DOL case numbers (G-, A-, P-, I-, H-, JO-A- or C-).",
      };
    }
    const asked = read.slice(0, MAX_CASES_PER_ADDRESS);

    // The owner of the inbox, signed in: every case of the list is watched now.
    const own = await ownProvedAccount(ctx, email);
    if (own) {
      let watching = 0;
      let refusal: string | null = null;
      for (const caseNumber of asked) {
        const r = await watchAtProvedAddress(ctx, email, caseNumber, args.source ?? "case-list-form");
        if (r.watching) watching += 1;
        else refusal = r.message;
      }
      if (watching === 0) return { ok: false, message: refusal ?? "None of those could be watched." };
      await finishProvedWatches(ctx, email);
      await startTicked(ctx, email, args, args.source);
      const cases = watching === 1 ? "case" : "cases";
      return startedReply(
        `Watching ${formatInt(watching)} ${cases}. We'll email ${email} when DOL's status changes.${refusal ? ` ${refusal}` : ""}`,
      );
    }

    const reply = { ok: true, message: listReply(read.length) };

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "case_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) {
        return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
      }
    }

    // Every row the address holds: at the ceiling this is all of them, and one extra detects it.
    const forThisAddress = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_CASES_PER_ADDRESS + 1);
    const held = new Map(forThisAddress.map((r) => [r.caseNumber, r]));
    const now = Date.now();
    const lastSent = forThisAddress.reduce<number>((acc, r) => Math.max(acc, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;

    // What this request stages. A watched case needs no confirmation. Inside the ten minutes a case already
    // staged was named by the email that started them, or is owed the follow-up already.
    let room = Math.max(0, MAX_CASES_PER_ADDRESS - forThisAddress.length);
    const toStage: { caseNumber: string; existing: Doc<"caseStatusAlerts"> | null }[] = [];
    for (const caseNumber of asked) {
      const existing = held.get(caseNumber) ?? null;
      if (existing) {
        const staged = existing.pendingCaseNumber !== undefined;
        const watched =
          !staged &&
          existing.confirmedAt !== undefined &&
          existing.unsubscribedAt === undefined &&
          existing.caseClosedAt === undefined;
        if (!watched && !(inCooldown && staged)) toStage.push({ caseNumber, existing });
      } else if (room > 0) {
        // Only a new row can pass the ceiling; past it the rest of the list is left out.
        room -= 1;
        toStage.push({ caseNumber, existing: null });
      }
    }
    if (toStage.length === 0) return reply;

    /** Stage one case: applied only by a click from the inbox, like every request on this endpoint. */
    const stage = async (
      s: (typeof toStage)[number],
      mark: { lastConfirmationSentAt: number; confirmationOwed: undefined } | { confirmationOwed: true },
    ) => {
      if (s.existing) {
        await ctx.db.patch(s.existing._id, { pendingCaseNumber: s.caseNumber, ...mark });
        return;
      }
      await ctx.db.insert("caseStatusAlerts", {
        email,
        caseNumber: s.caseNumber,
        createdAt: now,
        source: args.source,
        pendingCaseNumber: s.caseNumber,
        ...("lastConfirmationSentAt" in mark
          ? { lastConfirmationSentAt: mark.lastConfirmationSentAt }
          : { confirmationOwed: true as const }),
      });
    };

    if (inCooldown) {
      // No second email inside the ten minutes and no lost request: held for the one follow-up.
      const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
      for (const s of toStage) await stage(s, { confirmationOwed: true });
      if (!scheduled) {
        await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.caseAlerts.followUpConfirmation, {
          email,
        });
      }
      return reply;
    }

    // Charged before the write, and a full pool queues the whole list before any row exists (see `subscribe`).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "caseConfirm");
      if (!budget.allowed) {
        log.warn("list confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "caseList",
          pool: "caseConfirm",
          email,
          // The numbers as read, so the queue keeps a short payload and the replay reads the same list.
          args: { ...replayArgs(args), caseNumbers: asked },
          resetInMs: budget.resetInMs,
        });
      }
    }

    for (const s of toStage) await stage(s, { lastConfirmationSentAt: now, confirmationOwed: undefined });

    const includesNews = args.news === true;
    if (includesNews) await stageNewsFor(ctx, email, args.source);
    const includesNewsletter = args.newsletter === true;
    if (includesNewsletter) await stageNewsletterFor(ctx, email, args.source);

    const [first, ...rest] = toStage.map((s) => s.caseNumber);
    await ctx.scheduler.runAfter(0, internal.caseAlerts.sendConfirmation, {
      email,
      caseNumber: first!,
      alsoCases: rest,
      includesNews,
      includesNewsletter,
    });
    return reply;
  },
});

/**
 * A signed-in person watching their own case, from onboarding.
 *
 * The alert goes to the account's own address and nowhere else, so nobody can
 * point it at a stranger's inbox. When sign-in already proved that address (a
 * code for a password account, Google for a Google one) the row is confirmed
 * here: a "confirm your address" email would ask them to prove what they just
 * proved. An account whose address was never verified takes the ordinary
 * double opt-in through `subscribe`, email and all.
 */
interface WatchResult {
  ok: boolean;
  message: string;
  caseNumber?: string;
  confirmationSent?: boolean;
}

export const watchMyCase = mutation({
  args: { caseNumber: v.string() },
  returns: v.object({
    ok: v.boolean(),
    message: v.string(),
    /** The number as stored, for the case page link. */
    caseNumber: v.optional(v.string()),
    /** True when a confirmation email was sent instead of watching at once. */
    confirmationSent: v.optional(v.boolean()),
  }),
  // Annotated: the handler calls back into this module through `internal`,
  // and an inferred return type there types the whole generated API as any.
  handler: async (ctx, args): Promise<WatchResult> =>
    watchCaseForUser(ctx, await getCurrentUserId(ctx), args.caseNumber, "onboarding"),
});

/**
 * The one rule behind a signed-in person's watch on a DOL case number, wherever they ask from: onboarding
 * (`watchMyCase`) and the browser extension (convex/extensionLink.ts). The alert goes only to the account's own
 * address, confirmed at once when sign-in already proved it.
 */
export async function watchCaseForUser(
  ctx: MutationCtx,
  userId: Id<"users">,
  typedCaseNumber: string,
  source: string,
): Promise<WatchResult> {
  const args = { caseNumber: typedCaseNumber };
  {
    const user = await ctx.db.get(userId);
    const email = user?.email?.trim().toLowerCase();
    if (!user || user.deletedAt || !email || !isPlausibleEmail(email)) {
      return { ok: false, message: "Your account has no email address we can send alerts to." };
    }
    // Length before the shape rule, the cheap guard first.
    const parsed = args.caseNumber.length <= 64 ? normaliseFlagCaseNumber(args.caseNumber) : null;
    if (!parsed) {
      return {
        ok: false,
        message: "That doesn't look like a DOL case number (G-, A-, P-, I-, H-, JO-A- or C-).",
      };
    }
    const caseNumber = parsed.caseNumber;

    if (!(await isEmailVerified(ctx, userId))) {
      const sent: { ok: boolean; message: string } = await ctx.runMutation(internal.caseAlerts.subscribe, {
        email,
        caseNumber,
        source,
      });
      return { ok: sent.ok, message: sent.message, caseNumber, confirmationSent: sent.ok };
    }

    const watched = await watchAtProvedAddress(ctx, email, caseNumber, source);
    if (watched.watching) await finishProvedWatches(ctx, email);
    return { ok: watched.ok, message: watched.message, caseNumber };
  }
}

/**
 * Watch one case at an address already proved, on the address's own say: a fresh act by the inbox's owner, so it may
 * put back an address that left. `watching` says an alert is on; consent and the first reading are the caller's
 * (`finishProvedWatches`), once for however many it asks for.
 */
async function watchAtProvedAddress(
  ctx: MutationCtx,
  email: string,
  caseNumber: string,
  source: string,
): Promise<{ ok: boolean; message: string; watching: boolean }> {
  const now = Date.now();
  const existing = await ctx.db
    .query("caseStatusAlerts")
    .withIndex("by_email_case", (q) => q.eq("email", email).eq("caseNumber", caseNumber))
    .first();
  if (existing?.caseClosedAt !== undefined && existing.unsubscribedAt === undefined) {
    return {
      ok: true,
      message: "DOL decided this case over a year ago and nothing has moved since, so there's nothing left to watch.",
      watching: false,
    };
  }
  if (existing) {
    await ctx.db.patch(existing._id, {
      confirmedAt: existing.confirmedAt ?? now,
      pendingCaseNumber: undefined,
      confirmationOwed: undefined,
      unsubscribedAt: undefined,
    });
  } else {
    const held = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_CASES_PER_ADDRESS);
    if (held.length >= MAX_CASES_PER_ADDRESS) {
      return {
        ok: false,
        message: `One address can watch ${MAX_CASES_PER_ADDRESS} cases, and yours already does.`,
        watching: false,
      };
    }
    await ctx.db.insert("caseStatusAlerts", { email, caseNumber, createdAt: now, source, confirmedAt: now });
  }
  return { ok: true, message: `Watching it. We'll email ${email} when DOL's status changes.`, watching: true };
}

async function finishProvedWatches(ctx: MutationCtx, email: string): Promise<void> {
  await recordConsentAtConfirm(ctx, email);
  // The first alert must be a change, not today's status restated.
  await ctx.scheduler.runAfter(0, internal.caseAlerts.seedLastSeen, { email });
}

/**
 * Clear the cooldown stamp after a send that did not go out.
 *
 * `lastConfirmationSentAt` is written before the send because it has to be: it
 * is what stops a repeat request mailing the same address again. So it records
 * INTENT. Without this, a Resend outage leaves a real person looking at "check
 * your inbox", holding no email, and silently no-op'd for ten minutes.
 */
/** Times a follow-up waits for the cooldown or the day's confirmations to free before it gives up. */
const FOLLOW_UP_TRIES = 6;

/**
 * The one confirmation for every case an address typed inside another confirmation's ten minutes.
 *
 * Scheduled by `subscribe` for the moment the cooldown ends. By then the first email's click has usually
 * confirmed everything and there's nothing owed: it sends nothing. Otherwise it charges the confirmation pool
 * once, stamps every owed row, and sends ONE email that names them all. When the cooldown has moved (another
 * confirmation went in between) or the pool is spent, it tries again later, a bounded number of times, and then
 * clears the mark and records the failure, so a later sign-up from the address can schedule a fresh one.
 */
export const followUpConfirmation = internalMutation({
  args: { email: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(MAX_CASES_PER_ADDRESS);
    const owed = rows.filter((r) => r.confirmationOwed === true);
    // Still waiting for a click: staged, and not opted out since.
    const waiting = owed.filter((r) => r.pendingCaseNumber !== undefined);
    for (const r of owed) {
      if (r.pendingCaseNumber === undefined) await ctx.db.patch(r._id, { confirmationOwed: undefined });
    }
    if (waiting.length === 0) return null;

    const now = Date.now();
    const attempt = args.attempt ?? 0;
    const lastSent = rows.reduce<number>((acc, r) => Math.max(acc, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    const budget = inCooldown ? null : await admitConfirmation(ctx, "caseConfirm");
    if (inCooldown || !budget?.allowed) {
      if (attempt + 1 >= FOLLOW_UP_TRIES) {
        for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined });
        log.error("a follow-up confirmation gave up; the cases stay staged for a later click or sign-up", {
          cases: waiting.length,
        });
        return null;
      }
      const at = inCooldown ? lastSent + CONFIRMATION_COOLDOWN_MS : now + Math.min(budget?.resetInMs ?? MS_PER_HOUR, MS_PER_HOUR);
      await ctx.scheduler.runAt(at, internal.caseAlerts.followUpConfirmation, { email: args.email, attempt: attempt + 1 });
      return null;
    }

    for (const r of waiting) {
      await ctx.db.patch(r._id, { confirmationOwed: undefined, lastConfirmationSentAt: now });
    }
    const numbers = waiting.map((r) => r.pendingCaseNumber as string).sort();
    await ctx.scheduler.runAfter(0, internal.caseAlerts.sendConfirmation, {
      email: args.email,
      caseNumber: numbers[0]!,
      alsoCases: numbers.slice(1),
    });
    return null;
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string(), caseNumber: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email_case", (q) =>
        q.eq("email", args.email).eq("caseNumber", args.caseNumber),
      )
      .first();
    if (row) await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

/**
 * Render a template to HTML, or return undefined and send text only.
 *
 * The renderer and the templates are imported DYNAMICALLY and that is
 * load-bearing. Convex loads a whole module for any function in it, and this
 * file also holds `subscribe`, the mutation behind an unauthenticated HTTP
 * route. A static `react-email` import (its render) makes every cold subscribe pay
 * for a React renderer it never uses.
 *
 * `render` is async and can throw. Inside the sweep a throw is caught by the
 * per-subscriber handler, which correctly does NOT stamp the row, so a template
 * fault would leave every subscriber permanently due and silently unmailed.
 * Degrading to the text part delivers the alert.
 */
async function renderOrTextOnly(
  ctx: Parameters<typeof recordError>[0],
  where: string,
  build: () => Promise<ReactElement>,
): Promise<string | undefined> {
  try {
    const { render } = await import("react-email");
    return await render(await build());
  } catch (error) {
    log.error("email render failed, sending text only", { where });
    await recordError(ctx, "action", where, error);
    return undefined;
  }
}

/**
 * The mirror's own as-of date for ONE program's corpus, formatted, or null.
 *
 * Per program, because each ingest stamps its own `data_freshness` row and
 * they refresh on different schedules. Dating a prevailing wage alert with
 * the PERM sweep's timestamp would be a false provenance on the one line
 * whose entire job is provenance.
 */
async function mirrorAsOf(program: FlagProgram): Promise<string | null> {
  const row = await one(
    "SELECT as_of FROM data_freshness WHERE dataset = ?",
    [freshnessDatasetFor(program)],
  );
  const raw = row?.as_of;
  return typeof raw === "string" ? (formatAsOf(raw) ?? raw) : null;
}

/** Send the double opt-in confirmation. */
export const sendConfirmation = internalAction({
  args: {
    email: v.string(),
    caseNumber: v.string(),
    /**
     * Whether `subscribe` also staged a product-news opt-in for this address.
     *
     * Passed in rather than queried: `subscribe` schedules this action from
     * inside its own transaction, so a lookup here could run before the
     * staging commits and send an email that names nothing while the row
     * exists. Optional so anything already in flight when this shipped still
     * renders, and absent means "say nothing", which is the safe direction.
     */
    includesNews: v.optional(v.boolean()),
    includesNewsletter: v.optional(v.boolean()),
    /**
     * Other cases the same click confirms: the rest of a pasted list (`subscribeList`), or the ones typed
     * inside an earlier confirmation's ten minutes (`followUpConfirmation`). The email names each with its
     * status, because a click is consent only for what the email said.
     */
    alsoCases: v.optional(v.array(v.string())),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const alsoCases = args.alsoCases ?? [];
    /** A failed send frees every row this email named, so typing the numbers again isn't swallowed. */
    const freeNamed = async () => {
      for (const caseNumber of [args.caseNumber, ...alsoCases]) {
        await ctx.runMutation(internal.caseAlerts.clearConfirmationCooldown, { email: args.email, caseNumber });
      }
    };
    try {
      const includesNews = args.includesNews === true;
      const includesNewsletter = args.includesNewsletter === true;
      const program = programOf(args.caseNumber);
      const noun = programNoun(program);
      const token = await makeUnsubscribeToken(
        args.email,
        unsubscribeSecret(),
        "case-confirm",
      );
      const confirmUrl = actionUrl("/case-alert/confirm", token);

      // Echo the case back so a typo is caught here rather than a year later.
      // A mirror outage must not block the confirmation, so this degrades
      // rather than throwing: a person who cannot confirm has no subscription
      // at all. Both parts then say the check couldn't run, never "we don't
      // hold it", which would call a correct number what a typo looks like.
      //
      // Every case the email names is read, in one round trip: one statement per program table, because a
      // list can hold a PERM case and a wage request and they live in different tables.
      const named = [args.caseNumber, ...alsoCases];
      const onRecord = new Map<string, Row>();
      let current: Row | null = null;
      let asOf: string | null = null;
      let lookupFailed = false;
      try {
        const statements: Statement[] = [];
        for (const [program, numbers] of groupByProgram(named)) {
          const marks = placeholders(numbers.length);
          if (!marks) continue;
          statements.push({
            sql: `SELECT case_number, current_status, employer_name, fetched_at
                    FROM ${statusTableFor(program)} WHERE case_number IN (${marks})`,
            args: numbers,
          });
        }
        for (const row of (await query(statements)).flat()) {
          if (typeof row.case_number === "string") onRecord.set(row.case_number, row);
        }
        current = onRecord.get(args.caseNumber) ?? null;
        // The day this case's own status was first seen, not the corpus-wide
        // freshness stamp, which would date every case alike.
        asOf = observedLabel(current?.fetched_at);
      } catch (error) {
        lookupFailed = true;
        log.error("mirror unreadable during confirmation");
        await recordError(ctx, "action", "caseAlerts.sendConfirmation.mirror", error);
      }

      const status =
        typeof current?.current_status === "string"
          ? current.current_status
          : null;
      const employer =
        typeof current?.employer_name === "string"
          ? current.employer_name
          : null;
      /** Each named case with DOL's status as we hold it, or null. Only a list of several is drawn as one. */
      const cases = named.map((caseNumber) => {
        const held = onRecord.get(caseNumber)?.current_status;
        return { caseNumber, status: typeof held === "string" ? held : null };
      });
      const several = cases.length > 1;
      const notHeld = cases.filter((c) => c.status === null).length;

      const html = await renderOrTextOnly(
        ctx,
        "caseAlerts.sendConfirmation.render",
        async () => {
          const { CaseAlertConfirm } = await import(
            "../src/emails/CaseAlertConfirm"
          );
          return CaseAlertConfirm({
            caseNumber: args.caseNumber,
            currentStatus: status,
            employerName: employer,
            asOf,
            confirmUrl,
            includesNews,
            includesNewsletter,
            nounWithArticle: programNounWithArticle(program),
            lookupFailed,
            cases: several ? cases : undefined,
          });
        },
      );

      const result = await sendOrQueue(ctx, "case-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: several
          ? `Confirm alerts for ${formatInt(cases.length)} cases`
          : `Confirm alerts for ${noun} ${args.caseNumber}`,
        html,
        text: [
          ...(several
            ? [
                `You asked to be told when the Department of Labor's status changes for ${formatInt(cases.length)} cases.`,
                "",
                ...cases.map((c) => `${c.caseNumber}: ${c.status ?? (lookupFailed ? "couldn't check" : "not in our records yet")}`),
                "",
                ...(lookupFailed
                  ? ["We couldn't check these case numbers just now. Check them against your receipts before you confirm.", ""]
                  : notHeld > 0
                    ? [
                        `We don't hold ${formatInt(notHeld)} of them yet. That's normal for a recent filing,`,
                        "and it's also what a typo looks like, so check against your receipts.",
                        "",
                      ]
                    : []),
                "Confirm here and we'll email you when the status of any of them changes:",
              ]
            : [
                `You asked to be told when the Department of Labor's status for ${programNounWithArticle(program)} changes.`,
                "",
                `Case number: ${args.caseNumber}`,
                ...(status
                  ? [
                      `DOL showed: ${status}${employer ? ` at ${employer}` : ""}`,
                      // The same words as the html: asOf is the day this status was first seen, not a check.
                      asOf ? `Shown since at least ${asOf}` : "We don't have a date for this status yet.",
                    ]
                  : lookupFailed
                    ? ["We couldn't check this case number just now. Check it against your receipt before you confirm."]
                    : [
                        "We don't hold this case number yet. That's normal for a recent filing,",
                        "and it's also what a typo looks like, so check it against your receipt.",
                      ]),
                "",
                "Confirm here and we'll email you when its status changes:",
              ]),
          confirmUrl,
          "",
          // The text part must not disagree with the HTML: both name the news
          // opt-in or neither does. One click confirming two things is only
          // consent for the second if the email said so.
          ...(includesNews
            ? [
                "You also asked for occasional product news. The same click confirms that.",
                "",
              ]
            : []),
          ...(includesNewsletter
            ? [
                "You also asked for the weekly digest. The same click confirms that.",
                "",
              ]
            : []),
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          `${SITE_URL}/perm-case-status`,
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });

      // The SDK reports failure by RETURNING an error, not by throwing, so this
      // check is the only thing between a failed send and a silent one.
      if (result.error) {
        log.error("confirmation send failed", {
          error: result.error.message,
        });
        await recordError(
          ctx,
          "action",
          "caseAlerts.sendConfirmation",
          new Error(`Resend: ${result.error.name}: ${result.error.message}`),
        );
        await freeNamed();
      }
    } catch (error) {
      await recordError(ctx, "action", "caseAlerts.sendConfirmation", error);
      await freeNamed();
    }
    return null;
  },
});

// ============================================================================
// Confirm / unsubscribe (driven by the HTTP routes)
// ============================================================================

/**
 * Every subscription row for the address a token names.
 *
 * The token signs `<purpose>:<email>` and carries no case number, so both
 * actions are address-scoped. That is the correct shape for each of them for a
 * different reason. Unsubscribe MUST be address-scoped: `List-Unsubscribe` in
 * Gmail means "stop mailing me", and a one-click that silenced one of a
 * person's three cases would be a broken promise. Confirm is address-scoped
 * because the click proves control of the inbox, which is the same proof for
 * every case staged from it.
 */
async function rowsForToken(
  ctx: MutationCtx,
  token: string,
  purpose: TokenPurpose,
): Promise<Doc<"caseStatusAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), purpose);
  if (!email) return [];
  const rows: Doc<"caseStatusAlerts">[] = [];
  // A stop reaches where the account's mail went, for the week after its email changed. A confirm never does.
  for (const at of purpose.endsWith("-unsubscribe") ? await stopsReach(ctx, email) : [email]) {
    rows.push(...(await ctx.db.query("caseStatusAlerts").withIndex("by_email", (q) => q.eq("email", at)).take(MAX_CASES_PER_ADDRESS)));
  }
  return rows;
}

export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(
    v.object({
      email: v.string(),
      caseNumbers: v.array(v.string()),
      // True when nothing was waiting and the address is still on the list:
      // someone clicking their old confirmation link again (Oct 2 2026, a
      // subscriber of two weeks was told the link was "no longer valid").
      already: v.optional(v.boolean()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "case-confirm");
    if (all.length === 0) return null;

    const now = Date.now();
    const confirmed: string[] = [];
    const active: string[] = [];

    for (const row of all) {
      if (
        row.pendingCaseNumber === undefined &&
        row.confirmedAt !== undefined &&
        row.unsubscribedAt === undefined &&
        row.caseClosedAt === undefined &&
        row.caseNumber !== undefined
      ) {
        active.push(row.caseNumber);
      }
      // A confirm token never expires and is replayable by anyone who can read
      // the original email, including a corporate link scanner. So it is not a
      // fresh act of consent: only a NEW subscribe request, which is what
      // stages `pendingCaseNumber`, may put someone back on the list.
      if (row.pendingCaseNumber === undefined) continue;
      if (row.unsubscribedAt !== undefined && row.pendingCaseNumber === undefined) {
        continue;
      }

      const caseNumber = row.pendingCaseNumber;
      await ctx.db.patch(row._id, {
        confirmedAt: row.confirmedAt ?? now,
        caseNumber,
        pendingCaseNumber: undefined,
        confirmationOwed: undefined,
        unsubscribedAt: undefined,
        // Reopen a retired subscription only when the case number actually
        // MOVED. An explicit comparison, not a truthiness check: `subscribe`
        // stages a pending value on every request including a resubmit of the
        // number already on file, and the sibling module shipped exactly this
        // bug once, mailing a second "one alert, ever".
        ...(row.caseNumber !== caseNumber
          ? { caseClosedAt: undefined, lastSeenStatus: undefined }
          : {}),
      });
      await recordConsentAtConfirm(ctx, row.email);
      confirmed.push(caseNumber);
    }

    // Nothing staged: say so only to someone still on the list. An opted-out
    // address still gets null, so an old link can't even confirm it was there.
    if (confirmed.length === 0) {
      return active.length > 0 ? { email: all[0]!.email, caseNumbers: active, already: true } : null;
    }

    // Seed `lastSeenStatus` from the mirror right now, so the first alert is a
    // genuine transition rather than a restatement of what was already true
    // when they signed up. Runs in an action because a mutation cannot fetch.
    await ctx.scheduler.runAfter(0, internal.caseAlerts.seedLastSeen, {
      email: all[0]!.email,
    });

    // Confirming the alert also confirms a pending product-news opt-in for
    // the address: the confirmation email named both, and the click proves
    // the same inbox for both. No staged news row means a no-op.
    await ctx.runMutation(internal.emailPrefs.confirmNewsForEmail, {
      email: all[0]!.email,
    });
    await ctx.runMutation(internal.emailPrefs.confirmNewsletterForEmail, {
      email: all[0]!.email,
    });

    return { email: all[0]!.email, caseNumbers: confirmed };
  },
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "case-unsubscribe");
    if (all.length === 0) return false;
    const now = Date.now();
    for (const row of all) {
      // Also drop any staged case number. Leaving one would mean a replayed
      // confirm link could resurrect them through the pending path.
      await ctx.db.patch(row._id, {
        unsubscribedAt: now,
        pendingCaseNumber: undefined,
        confirmationOwed: undefined,
      });
    }
    for (const email of new Set(all.map((r) => r.email))) await dropQueued(ctx, email, "case");
    // The PERMs a watched wage request may have led to go with its alerts.
    for (const email of new Set(all.map((r) => r.email))) await dropQueued(ctx, email, "match");
    return true;
  },
});

// ============================================================================
// The sweep
// ============================================================================

/** The newest check stamp on a live row: a fresh pass starts past it, so it covers every row however recent. */
export const newestCheck = internalQuery({
  args: {},
  returns: v.union(v.number(), v.null()),
  handler: async (ctx) => {
    const row = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_alert_sweep", (q) => q.eq("unsubscribedAt", undefined).eq("caseClosedAt", undefined))
      .order("desc")
      .first();
    return row?.lastCheckedAt ?? null;
  },
});

/** Rows the sweep is allowed to look at, least recently checked first; with `before`, only those checked before it
 * (a row never checked counts: Convex orders undefined before every number). */
export const dueForCheck = internalQuery({
  args: { limit: v.number(), before: v.optional(v.number()) },
  returns: v.array(
    v.object({
      _id: v.id("caseStatusAlerts"),
      email: v.string(),
      caseNumber: v.string(),
      lastSeenStatus: v.optional(v.string()),
      lastAlertSentAt: v.optional(v.number()),
      decidedAt: v.optional(v.number()),
    }),
  ),
  handler: async (ctx, args) => {
    const out: {
      _id: Id<"caseStatusAlerts">;
      email: string;
      caseNumber: string;
      lastSeenStatus?: string;
      lastAlertSentAt?: number;
      decidedAt?: number;
    }[] = [];

    for await (const row of ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_alert_sweep", (q) => {
        const live = q.eq("unsubscribedAt", undefined).eq("caseClosedAt", undefined);
        return args.before === undefined ? live : live.lt("lastCheckedAt", args.before);
      })) {
      // Double opt-in: an unconfirmed row is inert. Filtered here rather than
      // indexed because the index has already cut the read down to live rows
      // and `lastCheckedAt` must hold the range position.
      if (!row.confirmedAt) continue;
      out.push({
        _id: row._id,
        email: row.email,
        caseNumber: row.caseNumber,
        lastSeenStatus: row.lastSeenStatus,
        lastAlertSentAt: row.lastAlertSentAt,
        decidedAt: row.decidedAt,
      });
      if (out.length >= args.limit) break;
    }

    return out;
  },
});

/** Bump the cursor for every row this sweep looked at, changed or not. */
export const markChecked = internalMutation({
  /** `notBefore`: the pass's cutoff. A row stamped at or after it is out of that pass, whatever the clock reads. */
  args: { ids: v.array(v.id("caseStatusAlerts")), notBefore: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Math.max(Date.now(), args.notBefore ?? 0);
    for (const id of args.ids) await ctx.db.patch(id, { lastCheckedAt: now });
    return null;
  },
});

/**
 * Record the status a sweep observed WITHOUT sending anything.
 *
 * Used for the first sighting of a case we did not hold at confirm time. See
 * the module docstring: our first sight cannot tell an arrival from a
 * long-standing status, so it establishes the baseline instead of claiming
 * news.
 */
export const seedObserved = internalMutation({
  args: {
    id: v.id("caseStatusAlerts"),
    status: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.db.patch(args.id, {
      lastSeenStatus: args.status,
      lastCheckedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Claim the send for one subscriber and one status, before anything is
 * rendered. Two sweeps can run at once (the cron, the server's 5-minute check,
 * a sweep rescheduling itself), and both read the same due rows: without a
 * claim, both email the same change. Mutations are serialised per document,
 * so exactly one claim wins. False when the subscriber has already heard of
 * this status, or another sweep holds a fresh claim on it.
 *
 * A claim on this status older than ALERT_SEND_CLAIM_MS is a sweep that died.
 * If its alert reached the outbox (`deliveredSince`), the email went and only
 * recordAlert was lost: the row is recorded as told here and nothing is sent.
 * Otherwise the sweep died before its send, and this claim takes the row over.
 */
export const claimAlertSend = internalMutation({
  args: { id: v.id("caseStatusAlerts"), status: v.string(), isFinal: v.boolean() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    // A stop link clicked after the sweep read its rows wins: the row's live state is read here, at the claim.
    if (!row || row.confirmedAt === undefined || row.unsubscribedAt !== undefined || row.caseClosedAt !== undefined) {
      return false;
    }
    if (row.lastSeenStatus === args.status) return false;
    const now = Date.now();
    if (row.sendingStatus === args.status && row.sendingAt !== undefined) {
      if (now - row.sendingAt < ALERT_SEND_CLAIM_MS) return false;
      if (await deliveredSince(ctx, `case:${row._id}`, row.sendingAt)) {
        await stampAlerted(ctx, row, args.status, args.isFinal, now);
        return false;
      }
    }
    await ctx.db.patch(args.id, { sendingStatus: args.status, sendingAt: now });
    return true;
  },
});

/** The row as told about `status`: after a delivery, or for a lapsed claim whose alert went. */
async function stampAlerted(ctx: MutationCtx, row: Doc<"caseStatusAlerts">, status: string, isFinal: boolean, now: number) {
  await ctx.db.patch(row._id, {
    lastSeenStatus: status,
    lastAlertSentAt: now,
    lastCheckedAt: now,
    alertCount: (row.alertCount ?? 0) + 1,
    sendingStatus: undefined,
    sendingAt: undefined,
    // A decision starts the year of watching for an appeal or a reopening;
    // a move back out of a final status ends it (patching undefined deletes).
    decidedAt: isFinal ? now : undefined,
  });
}

/** A claimed send that didn't go out: free the row for the next sweep. */
export const releaseAlertSend = internalMutation({
  args: { id: v.id("caseStatusAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    // Patching undefined deletes the fields.
    await ctx.db.patch(args.id, { sendingStatus: undefined, sendingAt: undefined });
    return null;
  },
});

/** Stamp a subscription AFTER an alert has genuinely been delivered. */
export const recordAlert = internalMutation({
  args: {
    id: v.id("caseStatusAlerts"),
    status: v.string(),
    isFinal: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    await stampAlerted(ctx, row, args.status, args.isFinal, Date.now());
    return null;
  },
});

/** Start a decided case's year of watching without an email (first seen already decided). */
export const markDecided = internalMutation({
  args: { id: v.id("caseStatusAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.decidedAt !== undefined) return null;
    await ctx.db.patch(args.id, { decidedAt: Date.now() });
    return null;
  },
});

/** A year after the decision with nothing moved: the row leaves the sweep. */
export const retireWatched = internalMutation({
  args: { id: v.id("caseStatusAlerts") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.caseClosedAt !== undefined) return null;
    await ctx.db.patch(args.id, { caseClosedAt: Date.now() });
    return null;
  },
});

/**
 * Claim up to `want` sends against the global daily alert budget.
 *
 * One window read plus at most `granted` inserts, rather than `want` separate
 * check-and-record calls, each of which re-reads the window.
 */
export const claimAlertBudget = internalMutation({
  args: { want: v.number() },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (args.want <= 0) return 0;
    const state = await checkRateLimit(ctx, "all", CASE_ALERT_KEY, alertGlobalBudget());
    if (!state.allowed) {
      await noteRefusal(ctx, "caseAlert", args.want);
      return 0;
    }
    // `remaining` already accounts for the notional attempt this call
    // represents, so the grant is that plus the one it was counted against.
    const granted = Math.min(args.want, state.remaining + 1);
    await noteRefusal(ctx, "caseAlert", args.want - granted);
    for (let i = 0; i < granted; i++) {
      await recordRateLimitAttempt(ctx, "all", CASE_ALERT_KEY);
    }
    return granted;
  },
});

/** Seed `lastSeenStatus` for every confirmed row on one address. */
export const seedLastSeen = internalAction({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const subs = await ctx.runQuery(internal.caseAlerts.forEmail, {
        email: args.email,
      });
      const pending = subs.filter((s) => s.lastSeenStatus === undefined);
      if (pending.length === 0) return null;

      // One statement per program table, one round trip for all of them. An
      // address can hold a PERM and a wage request at once and they live in
      // different tables, so a single IN list cannot serve both.
      const statements: Statement[] = [];
      for (const [program, numbers] of groupByProgram(
        pending.map((s) => s.caseNumber),
      )) {
        const marks = placeholders(numbers.length);
        if (!marks) continue;
        statements.push({
          sql: `SELECT case_number, current_status FROM ${statusTableFor(program)}
                 WHERE case_number IN (${marks})`,
          args: numbers,
        });
      }
      if (statements.length === 0) return null;
      const current = (await query(statements)).flat();

      for (const row of current) {
        const num = typeof row.case_number === "string" ? row.case_number : null;
        const status =
          typeof row.current_status === "string" ? row.current_status : null;
        if (!num || !status) continue;
        const sub = pending.find((s) => s.caseNumber === num);
        if (!sub) continue;
        await ctx.runMutation(internal.caseAlerts.seedObserved, {
          id: sub._id,
          status: canonicalStatus(status),
        });
      }
    } catch (error) {
      // A seeding failure is recoverable: the sweep's own first-sighting path
      // does the same job. Recorded rather than thrown so a mirror outage does
      // not turn a successful confirmation into an error page.
      await recordError(ctx, "action", "caseAlerts.seedLastSeen", error);
    }
    return null;
  },
});

/** Confirmed subscriptions for one address. Used by the seeding action. */
export const forEmail = internalQuery({
  args: { email: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("caseStatusAlerts"),
      caseNumber: v.string(),
      lastSeenStatus: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const all = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(MAX_CASES_PER_ADDRESS);
    return all
      .filter((r) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined)
      .map((r) => ({
        _id: r._id,
        caseNumber: r.caseNumber,
        lastSeenStatus: r.lastSeenStatus,
      }));
  },
});

/** Everything the alert email needs about one case, beyond the transition. */
interface CaseContext {
  filingMonth: string | null;
  /** The filing day on DOL's record (a PERM's priority date), "YYYY-MM-DD". */
  filingDay: string | null;
  employerName: string | null;
  jobTitle: string | null;
  nowInStatus: number;
  cohortTotal: number;
  cohortPending: number;
  pendingAhead: number;
  employer: {
    name: string;
    slug: string;
    total: number;
    certified: number;
    denied: number;
    medianDays: number | null;
  } | null;
}

function num(v: string | number | null | undefined): number {
  return typeof v === "number" ? v : 0;
}

function str(v: string | number | null | undefined): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

/**
 * Context for one case, in ONE round trip.
 *
 * Five statements in a single Hrana pipeline rather than five fetches. They are
 * positional, so the destructure below must stay in the same order as the array
 * above it.
 */
async function caseContext(
  caseNumber: string,
  program: FlagProgram,
  status: string,
  employerSlug: string | null,
): Promise<CaseContext | null> {
  // Every count below is scoped to the case's OWN program, so "cases now at
  // this status" and "filed the same month as yours" compare a wage request
  // against wage requests. Counting a PWD against the PERM corpus would put a
  // large, confident and meaningless number in front of the reader.
  const table = statusTableFor(program);

  const base = await one(
    `SELECT filing_date, employer_name, job_title, submitted_date FROM ${table}
      WHERE case_number = ?`,
    [caseNumber],
  );
  if (!base) return null;

  const filingDate = str(base.filing_date);
  const month = filingDate ? filingDate.slice(0, 7) : null;

  const statements = [
    {
      sql: `SELECT count(*) AS n FROM ${table} WHERE current_status = ?`,
      args: [status] as (string | number | null)[],
    },
    {
      sql: `SELECT count(*) AS total, coalesce(sum(is_final), 0) AS decided
              FROM ${table} WHERE substr(filing_date, 1, 7) = ?`,
      args: [month ?? ""] as (string | number | null)[],
    },
    {
      sql: `SELECT count(*) AS n FROM ${table}
             WHERE is_final = 0 AND substr(filing_date, 1, 7) < ?`,
      args: [month ?? ""] as (string | number | null)[],
    },
    ...(employerSlug
      ? [
          {
            sql: `SELECT name, slug, total, certified, denied, median_days
                    FROM perm_entities WHERE kind = 'employer' AND slug = ?`,
            args: [employerSlug] as (string | number | null)[],
          },
        ]
      : []),
  ];

  const results = await query(statements);
  const censusRow = results[0]?.[0];
  const cohortRow = results[1]?.[0];
  const aheadRow = results[2]?.[0];
  const employerRow = employerSlug ? results[3]?.[0] : undefined;

  const cohortTotal = num(cohortRow?.total);
  const cohortDecided = num(cohortRow?.decided);

  return {
    filingMonth: month,
    filingDay: filingDayOnRecord(str(base.submitted_date), filingDate),
    employerName: str(base.employer_name),
    jobTitle: str(base.job_title),
    nowInStatus: num(censusRow?.n),
    cohortTotal,
    cohortPending: cohortTotal - cohortDecided,
    pendingAhead: num(aheadRow?.n),
    employer: employerRow
      ? {
          name: String(employerRow.name),
          slug: String(employerRow.slug),
          total: num(employerRow.total),
          certified: num(employerRow.certified),
          denied: num(employerRow.denied),
          medianDays:
            employerRow.median_days === null ? null : num(employerRow.median_days),
        }
      : null,
  };
}

/** The RFI funnel, on RFI alerts only. Null when the table is empty. */
async function rfiFunnel(): Promise<{
  resolved: number;
  certified: number;
  denied: number;
  withdrawn: number;
  tracked: number;
  observedAt: number;
} | null> {
  const row = await one(
    `SELECT total_tracked, rfi_resolved, rfi_certified, rfi_denied,
            rfi_withdrawn, observed_at
       FROM rfi_funnel ORDER BY observed_at DESC LIMIT 1`,
  );
  if (!row) return null;
  const resolved = num(row.rfi_resolved);
  if (resolved <= 0) return null;
  return {
    resolved,
    certified: num(row.rfi_certified),
    denied: num(row.rfi_denied),
    withdrawn: num(row.rfi_withdrawn),
    tracked: num(row.total_tracked),
    observedAt: num(row.observed_at),
  };
}

/**
 * Look at every live subscription, and mail the ones whose case has moved.
 *
 * Reads up to CHECK_BATCH_LIMIT rows in ascending `lastCheckedAt` order, which
 * is a round-robin over the whole table, and bumps that stamp for every row it
 * looked at whether or not anything changed. Sending is separately bounded by
 * ALERT_BATCH_LIMIT and by the global daily budget.
 *
 * ONE SWEEP IS A PASS OVER EVERY ROW CHECKED BEFORE IT BEGAN (`startedAt`). It
 * reschedules itself, carrying the same start, until no such row is left. Each
 * run stamps the rows it read at or after that start, so every run shrinks the
 * pass and the pass ends. Until Dec 7 2026 a run carried on only when it had
 * sent something, so a sweep asked for by a move ended after its first batch
 * whenever that batch was quiet, and the move itself, further down the table,
 * waited for a later run to reach it: hours, twice on Dec 2.
 *
 * `ctx.scheduler.runAfter` discards return values, so a function that hands
 * back `{ remaining }` and expects the scheduler to act on it resumes nothing:
 * the sibling module shipped that, and 60 of 100 due subscribers waited a month.
 * A failed read returns before anything is stamped and schedules nothing, so an
 * outage can't spin a timer against a service that is already down. Sends the
 * per-run cap held back (or that failed) get a fresh pass SWEEP_RESUME_DELAY_MS
 * after this one ends, and only when the pass delivered something, so the daily
 * budget running out ends the retries too.
 */
export const sweepCaseChanges = internalAction({
  args: { startedAt: v.optional(v.number()), heldBack: v.optional(v.boolean()) },
  returns: v.object({
    checked: v.number(),
    sent: v.number(),
    /** Handed to the daily bundle rather than sent now. */
    queued: v.number(),
    failed: v.number(),
    seeded: v.number(),
    remaining: v.boolean(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    checked: number;
    sent: number;
    queued: number;
    failed: number;
    seeded: number;
    remaining: boolean;
  }> => {
    // A new pass starts past every stamp already written, so it covers every row, even one a pass checked this
    // very millisecond (each pass stamps its rows at or after its own start).
    const startedAt =
      args.startedAt ?? Math.max(Date.now() + 1, ((await ctx.runQuery(internal.caseAlerts.newestCheck, {})) ?? 0) + 1);
    const due = await ctx.runQuery(internal.caseAlerts.dueForCheck, {
      limit: CHECK_BATCH_LIMIT + 1,
      before: startedAt,
    });
    const batch = due.slice(0, CHECK_BATCH_LIMIT);
    /** Rows checked before this pass began are still waiting past this batch. */
    const morePass = due.length > CHECK_BATCH_LIMIT;
    let remaining = morePass;
    /** What happens after this run: the pass carries on, or a fresh one retries what was held back. */
    const next = async (delivered: number, heldThisRun: boolean) => {
      const held = args.heldBack === true || (heldThisRun && delivered > 0);
      if (morePass) {
        await ctx.scheduler.runAfter(PASS_STEP_MS, internal.caseAlerts.sweepCaseChanges, {
          startedAt,
          ...(held ? { heldBack: true } : {}),
        });
      } else if (held) {
        await ctx.scheduler.runAfter(SWEEP_RESUME_DELAY_MS, internal.caseAlerts.sweepCaseChanges, {});
      }
      return morePass || held;
    };
    let sent = 0;
    let queued = 0;
    let failed = 0;
    let seeded = 0;

    if (batch.length === 0) {
      return { checked: 0, sent: 0, queued: 0, failed: 0, seeded: 0, remaining: false };
    }

    // One round trip for the whole batch, one statement per program table.
    // De-duplicated because several subscribers routinely watch the same case
    // (an employer and a beneficiary), and the IN lists are what bound this
    // read. Keying the result by case number alone is safe because a serial is
    // claimed by exactly one prefix, so the same number cannot exist in two
    // programs' tables.
    const uniqueCases = Array.from(new Set(batch.map((r) => r.caseNumber)));
    const statements: Statement[] = [];
    for (const [program, numbers] of groupByProgram(uniqueCases)) {
      const marks = placeholders(numbers.length);
      if (!marks) continue;
      statements.push({
        sql: `SELECT case_number, current_status, is_final, fetched_at
                FROM ${statusTableFor(program)} WHERE case_number IN (${marks})`,
        args: numbers,
      });
    }
    if (statements.length === 0) {
      return { checked: 0, sent: 0, queued: 0, failed: 0, seeded: 0, remaining: false };
    }

    const mirror = (await query(statements)).flat();
    const nowByCase = new Map<
      string,
      { status: string; isFinal: boolean; observedAt: string | null }
    >();
    for (const row of mirror) {
      const numKey = str(row.case_number);
      const status = str(row.current_status);
      if (!numKey || !status) continue;
      nowByCase.set(numKey, {
        status: canonicalStatus(status),
        isFinal: isFinalFlag(row.is_final),
        // Null only when the stamp can't be read. Passed through as null rather
        // than defaulted, so the template says so instead of inventing a date.
        observedAt: observedLabel(row.fetched_at),
      });
    }

    const now = Date.now();
    const changed: {
      sub: (typeof batch)[number];
      program: FlagProgram;
      status: string;
      isFinal: boolean;
      observedAt: string | null;
    }[] = [];

    for (const sub of batch) {
      const current = nowByCase.get(sub.caseNumber);
      // A case the mirror does not hold. Not an error and not a change: a
      // recent filing legitimately sits outside it for weeks.
      if (!current) continue;

      // First sighting. Establish the baseline, send nothing. See the module
      // docstring for why this is not a missed alert.
      if (sub.lastSeenStatus === undefined) {
        await ctx.runMutation(internal.caseAlerts.seedObserved, {
          id: sub._id,
          status: current.status,
        });
        seeded += 1;
        continue;
      }

      // THE CHANGE DETECTOR. Both sides are defined strings, canonicalised the
      // same way, compared with an explicit inequality.
      if (sub.lastSeenStatus === current.status) {
        // A decided case is watched for a year after its decision, then retired.
        // A row first seen already decided (or decided before Oct 7 2026) gets
        // its clock started here, quietly.
        if (current.isFinal) {
          if (sub.decidedAt === undefined) {
            await ctx.runMutation(internal.caseAlerts.markDecided, { id: sub._id });
          } else if (now - sub.decidedAt > WATCH_AFTER_DECISION_MS) {
            await ctx.runMutation(internal.caseAlerts.retireWatched, { id: sub._id });
          }
        }
        continue;
      }

      // A certification lapsing on its own clock: recorded, never emailed.
      if (isLapse(sub.lastSeenStatus, current.status)) {
        await ctx.runMutation(internal.caseAlerts.seedObserved, {
          id: sub._id,
          status: current.status,
        });
        continue;
      }

      // Safety valve against upstream churn. A real status change is rare, so
      // this only ever bites when the mirror is flapping.
      if (heldByCooldown(sub.lastAlertSentAt, now)) continue;

      changed.push({
        sub,
        program: programOf(sub.caseNumber),
        status: current.status,
        isFinal: current.isFinal,
        observedAt: current.observedAt,
      });
    }

    // Bump the cursor for everything looked at. Rows that produced an alert are
    // stamped again by `recordAlert`, which is harmless; the point is that a
    // row which did NOT change still advances, so the sweep round-robins.
    await ctx.runMutation(internal.caseAlerts.markChecked, {
      ids: batch.map((r) => r._id),
      notBefore: startedAt,
    });

    if (changed.length === 0) {
      remaining = await next(0, false);
      return { checked: batch.length, sent: 0, queued: 0, failed: 0, seeded, remaining };
    }

    // Claim the budget BEFORE rendering anything. A send that the budget will
    // refuse is a React render nobody reads.
    const want = Math.min(changed.length, alertBatchLimit());
    const granted = await ctx.runMutation(internal.caseAlerts.claimAlertBudget, {
      want,
    });
    if (granted < changed.length) remaining = true;
    if (granted === 0) {
      log.error("alert budget exhausted; nothing sent this sweep", {
        due: changed.length,
        limit: alertGlobalBudget().limit,
      });
      remaining = await next(0, true);
      return { checked: batch.length, sent: 0, queued: 0, failed: 0, seeded, remaining };
    }

    const sending = changed.slice(0, granted);

    // One as-of per program present in this batch, at most three reads. Says
    // COUNTED, not checked: the counting is genuinely ours, the statuses being
    // counted are not, and this is the corpus-wide refresh stamp rather than
    // any one case's check date, which is why the per-case date is carried
    // separately in `observedAt`.
    const provenanceByProgram = new Map<FlagProgram, string>();
    let permAsOf: string | null = null;
    for (const program of new Set(sending.map((c) => c.program))) {
      const asOf = await mirrorAsOf(program);
      if (program === "perm") permAsOf = asOf;
      provenanceByProgram.set(
        program,
        `Counted from DOL's own case status, checked daily${asOf ? `, as of ${asOf}` : ""}.`,
      );
    }

    // PERM ONLY. `rfi_funnel` is measured over PERM cases, so pasting it into
    // an alert about a wage request would be a rate from one population
    // presented beside a case in another.
    const funnel = sending.some(
      (c) => c.program === "perm" && showsRfiFunnel(c.status),
    )
      ? await rfiFunnel()
      : null;

    for (const { sub, program, status, isFinal, observedAt } of sending) {
      // Another sweep is sending this one, or already has.
      if (!(await ctx.runMutation(internal.caseAlerts.claimAlertSend, { id: sub._id, status, isFinal }))) continue;
      let delivered = false;
      try {
        const { slugify } = await import("../src/lib/entitySlug");
        const base = await one(
          `SELECT employer_name FROM ${statusTableFor(program)}
             WHERE case_number = ?`,
          [sub.caseNumber],
        );
        const employerRaw = str(base?.employer_name);
        const context = await caseContext(
          sub.caseNumber,
          program,
          status,
          employerRaw ? slugify(employerRaw) : null,
        );
        if (!context) {
          log.error("case vanished from the mirror mid-sweep", {
            resourceId: sub._id,
          });
          continue;
        }

        const token = await makeUnsubscribeToken(
          sub.email,
          unsubscribeSecret(),
          "case-unsubscribe",
        );
        const unsubUrl = actionUrl("/case-alert/unsubscribe", token);
        const prefsUrl = await prefsLink(sub.email, unsubscribeSecret(), `case:${sub._id}`);
        const caseUrl = casePageUrl(sub.caseNumber);
        // The last alert asks how useful the alerts were (convex/alertRatings.ts),
        // once the owner has switched the row on.
        const ratingUrl =
          isFinal && ratingsOn() ? await ratingLink(sub.email, sub.caseNumber, unsubscribeSecret()) : null;
        const noun = programNoun(program);
        // Whether to tell them of the application that may follow this filing, asked of someone whose follow is from
        // before the policy named that. A filing DOL refused has none to follow.
        const mayFollow = !isFinal || awaitsNextStep(sub.caseNumber, status);
        const offer =
          mayFollow && (await ctx.runMutation(internal.alertUses.askAboutNext, { id: sub._id }))
            ? await alertUseOffer(sub.email, "seasonalNext", unsubscribeSecret(), sub.caseNumber)
            : null;
        // The map is keyed off this same list, so the fallback is unreachable.
        // It says the sentence WITHOUT a date rather than an empty string, so
        // an impossible miss degrades to honest copy instead of a blank line
        // where the provenance should be.
        const contextProvenance =
          provenanceByProgram.get(program) ??
          "Counted from DOL's own case status, checked daily.";
        // PERM ONLY, and this is a correctness floor rather than a style
        // choice. Every gloss in `statusMeaning` cites PERM regulation - the
        // CERTIFIED one promises a 180-day window to file the I-140, which is
        // simply untrue of a certified LCA. A plausible wrong explanation of a
        // government status is worse than none, because the reader cannot tell
        // them apart and will act on it. Non-PERM programs get no sentence
        // until one can be sourced; the template already renders nothing.
        const meaning = program === "perm" ? statusMeaning(status) : null;
        const approved = isProgramApproval(program, status);
        const tone = !isFinal || approved ? "live" : "closed";
        // What comes next (convex/lib/alertNextSteps.ts). The day DOL's record
        // moved is read only for the certification, whose I-140 window the
        // email counts from it. A denial gets the rule alone: the day our sweep
        // saw it can follow the letter's date, and a day counted from it could
        // come out later than the real one, which the app never shows.
        const certified = program === "perm" && isFinal && approved;
        const decidedOn = certified
          ? await dayRecordMoved(sub.caseNumber, status).catch((error: unknown) => {
              // The block still goes, with the rule and no computed day.
              log.error("decision day unreadable", { resourceId: sub._id, error });
              return null;
            })
          : null;
        // The ask for post-PERM dates goes with a PERM case's certification only: an expiry, a denial or another
        // program's approval has nothing after it to report here.
        const timelineUrl = program === "perm" && /^CERTIFIED$/i.test(status.trim()) ? `${caseUrl}#timeline` : null;
        const steps = nextStepsFor({
          program,
          caseNumber: sub.caseNumber,
          status,
          isFinal,
          approved,
          priorityDate: program === "perm" ? context.filingDay : null,
          // This address is confirmed, so its own email may carry a link that turns the alert on in one tap.
          bulletinUrl: certified ? await bulletinStartUrl(sub.email, unsubscribeSecret(), context.filingDay, Date.now()) : null,
          certifiedOn: decidedOn,
          employerName: context.employerName,
          jobTitle: context.jobTitle,
        });
        const next = stepsForEmail(steps, timelineUrl);
        const alsoLinks = alsoLinksFor({ program, status, isFinal });
        const road = roadBox(sub.caseNumber, { isFinal, bad: caseStatusTint(status) === "bad" });

        const contextRows = [
          { label: "Cases now at this status", value: formatInt(context.nowInStatus) },
          ...(context.cohortTotal > 0
            ? [
                {
                  label: "Filed the same month as yours",
                  value: formatInt(context.cohortTotal),
                },
                {
                  label: "Of those, still pending",
                  value: formatInt(context.cohortPending),
                },
                {
                  label: "Pending cases filed earlier",
                  value: formatInt(context.pendingAhead),
                },
              ]
            : []),
        ];

        const rfi = program === "perm" && showsRfiFunnel(status) ? funnel : null;
        const rfiProvenance = rfi
          ? `Observed across ${formatInt(rfi.tracked)} tracked cases, from DOL's case status on flag.dol.gov${permAsOf ? `, as of ${permAsOf}` : ""}.`
          : null;
        const employer = context.employer && context.employer.total > 0 ? context.employer : null;
        const employerProvenance = "DOL's published PERM disclosure files, FY2024 to FY2026.";
        const employerUrl = context.employer ? `${SITE_URL}/perm-employers/${context.employer.slug}` : null;

        const html = await renderOrTextOnly(
          ctx,
          "caseAlerts.sweepCaseChanges.render",
          async () => {
            const { CaseStatusChanged } = await import(
              "../src/emails/CaseStatusChanged"
            );
            return CaseStatusChanged({
              caseNumber: sub.caseNumber,
              employerName: context.employerName,
              jobTitle: context.jobTitle,
              fromStatus: sub.lastSeenStatus!,
              toStatus: status,
              tone,
              meaning,
              isFinal,
              observedAt,
              contextRows,
              contextProvenance,
              rfi,
              rfiProvenance,
              employer,
              employerProvenance,
              employerUrl,
              caseUrl,
              unsubscribeUrl: unsubUrl,
              prefsUrl,
              ratingUrl,
              offer,
              next,
              alsoLinks,
            });
          },
        );

        // Through the daily delivery path: sent now when this is the only
        // thing the address follows, otherwise merged into its one email of
        // the day. See convex/lib/alertDelivery.ts.
        const result = await deliverAlert(ctx, {
          email: sub.email,
          kind: "case",
          ref: `case:${sub._id}`,
          subject: `Your ${noun} is now ${status}`,
          html,
          listUnsubscribe: unsubUrl,
          summary: {
            title: sub.caseNumber,
            line: `${prettyStatus(sub.lastSeenStatus!)} to ${prettyStatus(status)}`,
            url: caseUrl,
            tone: !isFinal ? "neutral" : tone === "live" ? "good" : "bad",
          },
          text: [
            ...caseChangeLines({ noun, caseNumber: sub.caseNumber, from: sub.lastSeenStatus!, to: status }),
            ...(context.employerName
              ? ["", `${context.employerName}${context.jobTitle ? `, ${context.jobTitle}` : ""}`]
              : []),
            ...(meaning ? ["", meaning] : []),
            "",
            observedAt
              ? `DOL's record has shown this status since at least ${observedAt}.`
              : "We don't have a date for when DOL's record first showed this status.",
            // A final status IS the decision, so the disclaimer is for the rest.
            ...(isFinal ? [] : ["It isn't a decision on your case and it isn't a prediction of one."]),
            "",
            `Open this case: ${caseUrl}`,
            "",
            ...nextStepsText(next),
            // Counts of other cases are for a case still waiting on DOL, in the HTML too.
            ...(rfi && !isFinal
              ? [
                  `How ${formatInt(rfi.resolved)} earlier RFIs ended: ${formatInt(rfi.certified)} certified, ${formatInt(rfi.denied)} denied, ${formatInt(rfi.withdrawn)} withdrawn.`,
                  `${rfiProvenance} That's a count of other cases. It says nothing about how yours resolves.`,
                  "",
                ]
              : []),
            ...(employer && !isFinal && !rfi
              ? [
                  `How DOL decided ${formatInt(employer.total)} ${employer.total === 1 ? "case" : "cases"} at this employer: ${formatInt(employer.certified)} certified, ${formatInt(employer.denied)} denied.${employer.medianDays !== null ? ` Half were decided within ${formatInt(employer.medianDays)} days.` : ""}`,
                  employerProvenance,
                  `Every PERM decision DOL has published for this employer: ${employerUrl}`,
                  "",
                ]
              : []),
            ...(isFinal ? [] : ["Where this sits:", ...contextRows.map((r) => `  ${r.label}: ${r.value}`), contextProvenance, ""]),
            ...boxText(road),
            ...alsoLinks.map((l) => `${l.text}: ${l.href}`),
            ...(alsoLinks.length > 0 ? [""] : []),
            isFinal
              ? "DOL has decided this case. We'll keep watching it for a year in case it's appealed or reopened, and we'll email you only if it moves."
              : "We'll email you again if it moves again.",
            ...offerText(offer),
            ...(ratingUrl
              ? ["", `How useful were these alerts? Rate them from 1 to 5: ${ratingUrl}`]
              : []),
            `Email preferences: ${prefsUrl}`,
            `Stop these alerts: ${unsubUrl}`,
            "",
            "PERM Tracker",
            TEXT_LEGAL_LINE,
          ].join("\n"),
        });

        if (result.status === "failed") {
          // Do NOT stamp the row. This subscriber stays due so a later sweep
          // retries them; advancing `lastSeenStatus` here would make the
          // transition look like old news and destroy the alert permanently.
          // A QUEUED alert is stamped below: the outbox owns its retries.
          failed += 1;
          log.error("alert send failed", {
            resourceId: sub._id,
            error: result.error,
          });
          await recordError(
            ctx,
            "action",
            "caseAlerts.sweepCaseChanges",
            new Error(`Resend: ${result.error}`),
          );
          continue;
        }

        // Set before the record, as the queue and match sweeps do: if recordAlert throws, the claim stays
        // instead of being freed for the next sweep to send again. Once it lapses, claimAlertSend finds this
        // alert in the outbox and records it.
        delivered = true;
        await ctx.runMutation(internal.caseAlerts.recordAlert, {
          id: sub._id,
          status,
          isFinal,
        });
        if (result.status === "sent") sent += 1;
        else queued += 1;
      } catch (error) {
        // One bad case must not stop the sweep for everyone behind it.
        failed += 1;
        log.error("alert send threw", { resourceId: sub._id, error });
        await recordError(ctx, "action", "caseAlerts.sweepCaseChanges", error);
      } finally {
        // recordAlert cleared the claim on a delivery; a send that didn't go frees it.
        if (!delivered) {
          await ctx.runMutation(internal.caseAlerts.releaseAlertSend, { id: sub._id }).catch((e: unknown) => {
            log.error("releasing a send claim failed; it expires on its own", { resourceId: sub._id, error: e });
          });
        }
      }
    }

    const delivered = sent + queued;
    remaining = await next(delivered, granted < changed.length || failed > 0);
    if (failed > 0 && delivered === 0) {
      log.error("case sweep: every send in this run failed; the next pass retries", { checked: batch.length, failed });
    }

    return { checked: batch.length, sent, queued, failed, seeded, remaining };
  },
});
