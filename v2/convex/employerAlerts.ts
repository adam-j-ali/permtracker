/**
 * Follow an employer: an email when DOL moves its PERM cases, as a group or case by case.
 *
 * A follow has one of two sizes, chosen on the form and made live by the confirm click (`scope`):
 *
 * - "group" (the default, and every follow from before the choice existed): the employer-wide moves below;
 * - "each": every status change of every one of its cases, for the person who manages them. Read straight from
 *   the event log each sweep (`readCaseMoves`), filtered and worded by src/lib/employerCaseMoves.ts, with a
 *   watermark (`caseToldThrough`) as the change detector. One email a day at most, on days something changed.
 *
 * The census page (`/perm-employers/under-review`) shows where each
 * employer's pending cases stand; this tells a follower when that changes,
 * one employer at a time, from the list of employer-wide moves the daily
 * sweep already writes into `perm_docs['employer_stages']`:
 *
 * - `holdMoves`: a day five or more of the employer's cases went on hold or
 *   came off it;
 * - `decisionMoves`: a day a batch of them was decided, big against both the
 *   employer's queue and its own usual pace.
 *
 * The rules for both live in `scripts/ingest_case_status_direct.py` beside
 * their tests; this module only remembers which moves each follower has been
 * told (`toldMoves`) and mails the rest. Every sentence names who acted: DOL
 * holds, releases, certifies and denies; the employer withdraws. No reason
 * appears, because DOL publishes none.
 *
 * A law firm is a third kind of follow in the same table, off until the Privacy Policy names it: one email when DOL's
 * quarterly file adds cases it filed (convex/lib/firmFollow.ts, whose key marks its rows). An employer's H-1B filings
 * are a fourth, off the same way: one email for each week it filed new LCAs (convex/lib/h1bFollow.ts). An immigration
 * court is a fifth: one email a month when EOIR's file moved its figures (convex/lib/courtFollow.ts). An employer's open
 * jobs are a sixth, staged and confirmed here and told by a run of their own (convex/jobFollows.ts), and a followed
 * search of open jobs a seventh, told by the same run.
 *
 * ## Consent and budgets
 *
 * The same grammar as the other three alert kinds: an unauthenticated POST
 * stages a follow, a confirm click makes it live, the token is purpose-scoped
 * (`employer-confirm` / `employer-unsubscribe`), opt-outs are tombstones.
 * The employer's name in every email comes from our own records, looked up
 * by the HTTP route from the slug, never from the form, so nobody can make
 * this send words of their choosing to someone else's inbox.
 *
 * It claims no new line in the Resend arithmetic (convex/caseAlerts.ts):
 * confirmations share the case confirmations' pool, alerts share the case
 * alerts' pool (`convex/lib/alertBudgets.ts`), and every alert leaves through
 * `deliverAlert`, so a follower gets at most one email a day of these and
 * everything else that waits for the daily bundle (a case's own status change
 * goes at once).
 *
 * @module convex/employerAlerts
 */

import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  query as publicQuery,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { FROM_EMAIL, getResend, sendOrQueue } from "./lib/email";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { ownProvedAccount, startTicked, startedReply, type SignUpReply } from "./lib/ownAddress";
import { SITE_URL, actionUrl } from "./lib/links";
import { prefsLink } from "./lib/prefsLink";
import {
  makeUnsubscribeToken,
  verifyUnsubscribeToken,
} from "./lib/unsubscribeToken";
import { stopsReach } from "./lib/movedFrom";
import { one, placeholders, query } from "./lib/publicMirror";
import { recordError } from "./lib/errorRecording";
import { renderOrTextOnly } from "./lib/emailRender";
import {
  checkAndRecordRateLimit,
  checkRateLimit,
  recordRateLimitAttempt,
} from "./lib/rateLimit";
import { stageNewsFor, stageNewsletterFor } from "./lib/newsConsent";
import { formatInt } from "./lib/format";
import { createLogger } from "./lib/logging";
import {
  CASE_ALERT_KEY,
  noteRefusal,
  windowFor,
  CONFIRMATION_COOLDOWN_MS,
  SUBSCRIBE_IP_LIMIT,
  SWEEP_RESUME_DELAY_MS,
} from "./lib/alertBudgets";
import { deliverAlert } from "./lib/alertDelivery";
import { scaled } from "./lib/emailAllowance";
import { dropQueued } from "./lib/alertOutboxStore";
import {
  HOLD_STATUS,
  QUEUE_STATUS,
  employerMoves,
  longDate,
  parseEmployerStagesDoc,
  workedLabel,
  type EmployerMove,
  type EmployerStagesDoc,
} from "../src/lib/employerStages";
import {
  BULK_WRITE_ROWS,
  CASE_MOVE_READ_DAYS,
  DIRECT_SOURCE,
  EXPIRY_FROM,
  EXPIRY_TO,
  closingLine,
  filedLabel,
  followScope,
  groupCaseMoves,
  newestAt,
  realCaseMoves,
  rowsShown,
  unheardCaseMoves,
  type CaseMove,
  type CaseMoveRow,
  type FollowScope,
} from "../src/lib/employerCaseMoves";
import { connectionThrottleReply } from "./lib/throttleReply";
import { admitConfirmation, queueConfirmation, replayArgs } from "./confirmationQueue";
import { MS_PER_DAY, MS_PER_HOUR, easternDay } from "./lib/time";
import { isPlausibleEmail } from "./lib/emailShape";
import { TEXT_LEGAL_LINE } from "./lib/textFooter";
import type { PushMessage } from "./lib/uscisPushWords";
import { COUNT_CLOSING, followKind, followedSlug, promiseOf, stopWords, toldByJobsRun, type FollowKind, type MovedKind, type ToldInParts } from "./lib/followKinds";
import { NOTHING_STAGED, followStopped, samePicks, stagedPicks } from "./lib/followRow";
import {
  filterUnread,
  howOften,
  jobSearchKey,
  jobSearchOpen,
  jobSearchPath,
  jobStateOf,
  jobTitleOf,
  jobsAsked,
  jobsAt,
  jobsFollowOpen,
  jobsLimit,
  jobsPromiseFor,
  searchAsked,
  searchLimit,
  searchPlaceOf,
  searchPromiseFor,
  searchWords,
  searchWordsUnread,
  type JobFilter,
  type SearchSays,
} from "./lib/jobsFollow";
import { courtFollowOpen, courtMonthKey, courtMoveParts, courtMoveSentence, courtOfFollow, courtSubject, lastToldCourt, type CourtFigures } from "./lib/courtFollow";
import { courtHeading, shownCourts, type EoirDoc } from "../src/lib/eoirCourts";
import {
  filingWeek,
  h1bFollowOpen,
  h1bOfFollow,
  h1bTotal,
  h1bWeekKey,
  h1bWeekSentence,
  h1bWeekTold,
  weekWords,
  type FilingWeek,
  type JobCount,
} from "./lib/h1bFollow";
import {
  firmFollowOpen,
  firmOfFollow,
  firmQuarterKey,
  firmQuarterSentence,
  firmQuarterTold,
  quarterOf,
  type FirmQuarter,
} from "./lib/firmFollow";

const log = createLogger("EmployerAlerts");

/** Follows one address may hold. A product limit and a read bound. */
export const MAX_EMPLOYERS_PER_ADDRESS = 100;
/** Rows one sweep reads, and alerts one sweep may build. */
const CHECK_BATCH_LIMIT = 300;
export const alertBatchLimit = () => scaled(18);
/**
 * A move older than this many days is history, not news, and is never sent.
 * Seven days: the alert pool is shared, so a busy stretch can hold a move for
 * days, and a shorter window would drop it for good.
 */
const FRESH_DAYS = 7;
/** Keys remembered per follow; the doc holds at most 120 days of moves. */
const TOLD_CAP = 200;
const APPEAL_STATUSES = ["RECONSIDERATION APPEALS", "BALCA APPEALS", "REQUEST FOR REVIEW"];

/** Rows one sweep reads from the event log for the "each" follows: far above a real week, so a cut is logged. */
const CASE_MOVE_READ_CAP = 5000;
/** A job title in a case row: enough to recognise the case, never a paragraph. */
const TITLE_MAX = 60;

export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,119}$/;

const scopeValidator = v.union(v.literal("group"), v.literal("each"));
const saysValidator = v.union(v.literal("yes"), v.literal("unsaid"));

const NEUTRAL_REPLY = "Check your inbox to confirm.";

function unsubscribeSecret(): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
  return secret;
}

export function employerUrl(slug: string): string {
  return `${SITE_URL}/perm-employers/${slug}`;
}

/** The page of whatever a follow row follows (convex/lib/followKinds.ts): for a search, the finder with that search picked. */
const followUrl = (key: string, search: JobFilter = {}): string =>
  followKind(key) === "firm" ? `${SITE_URL}/perm-attorneys/${followedSlug(key)}`
  : followKind(key) === "court" ? `${SITE_URL}/immigration-courts/${followedSlug(key)}`
  : followKind(key) === "search" ? `${SITE_URL}${jobSearchPath(search)}`
  : employerUrl(followedSlug(key));

/** The button to that page under a confirmed follow. */
const FOLLOW_PAGE_LABEL: Record<FollowKind, string> = {
  employer: "See the employer's page",
  h1b: "See the employer's page",
  jobs: "See the employer's page",
  firm: "See the firm's page",
  court: "See the court's page",
  search: "See the jobs open now",
};

/** For the law firm pages: whether a firm can be followed yet (FIRM_FOLLOW_OPEN). */
export const firmOpen = publicQuery({ args: {}, returns: v.boolean(), handler: async () => firmFollowOpen() });

/** For the employer pages: whether an employer's H-1B filings can be followed yet (H1B_FOLLOW_OPEN). */
export const h1bOpen = publicQuery({ args: {}, returns: v.boolean(), handler: async () => h1bFollowOpen() });

/** For the employer pages: whether an employer's open jobs can be followed yet (JOBS_FOLLOW_OPEN). */
export const jobsOpen = publicQuery({ args: {}, returns: v.boolean(), handler: async () => jobsFollowOpen() });

/** For the sponsor finder: whether a search of open jobs can be followed yet (JOB_SEARCH_FOLLOW_OPEN). */
export const jobSearchesOpen = publicQuery({ args: {}, returns: v.boolean(), handler: async () => jobSearchOpen() });

/** For the court pages: whether an immigration court can be followed yet (COURT_FOLLOW_OPEN). */
export const courtOpen = publicQuery({ args: {}, returns: v.boolean(), handler: async () => courtFollowOpen() });

function caseUrl(caseNumber: string): string {
  return `${SITE_URL}/perm-case-status?case=${encodeURIComponent(caseNumber)}`;
}

/** Shift an ISO date by whole days, no time zone involved. */
function isoMinusDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** "Sep 24" for the move rows; the census date takes the long form. */
function shortDate(iso: string): string {
  return longDate(iso).replace(/^(\w{3})\w*/, "$1").replace(/, \d{4}$/, "");
}

// ============================================================================
// Who an employer is, from our own records
// ============================================================================

/**
 * The employer's name for a slug, or null when we hold no such employer.
 *
 * Published employers are in `perm_entities`; ones DOL has not published yet
 * are in `perm_live_only_index`. Both are primary-key reads. Used by the HTTP
 * route BEFORE `subscribe`, so the name in the confirmation email is ours.
 */
export async function employerNameFor(slug: string): Promise<string | null> {
  if (!SLUG_RE.test(slug)) return null;
  const published = await one(
    "SELECT name FROM perm_entities WHERE kind = 'employer' AND slug = ?",
    [slug],
  );
  if (typeof published?.name === "string" && published.name) return published.name;
  const live = await one("SELECT name FROM perm_live_only_index WHERE slug = ?", [slug]);
  return typeof live?.name === "string" && live.name ? live.name : null;
}

/** The same for a follow of its H-1B filings or open jobs: an employer with no PERM case has its page and name elsewhere. */
export async function h1bEmployerNameFor(slug: string): Promise<string | null> {
  const known = await employerNameFor(slug);
  if (known || !SLUG_RE.test(slug)) return known;
  const other = await one("SELECT name FROM employer_other_index WHERE slug = ?", [slug]);
  return typeof other?.name === "string" && other.name ? other.name : null;
}

// ============================================================================
// Subscribe
// ============================================================================

/** Internal: the only caller is the HTTP route, which verified the name. */
export const subscribe = internalMutation({
  args: {
    email: v.string(),
    slug: v.string(),
    employerName: v.string(),
    source: v.optional(v.string()),
    /** "each" for every case's status change, or for open jobs once a day; anything else is the group follow, or weekly. */
    scope: v.optional(scopeValidator),
    /** What a follow of open jobs keeps to: the title as `jobTitleOf` keeps it, a state's code, and for a search what a posting says. */
    jobTitle: v.optional(v.string()),
    jobState: v.optional(v.string()),
    jobSays: v.optional(saysValidator),
    news: v.optional(v.boolean()),
    newsletter: v.optional(v.boolean()),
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
    throttled: v.optional(v.boolean()),
    /** True when a full pool queued it (convex/confirmationQueue.ts). */
    queued: v.optional(v.boolean()),
  }),
  handler: async (ctx, args): Promise<SignUpReply> => {
    const email = args.email.trim().toLowerCase();
    if (!isPlausibleEmail(email)) {
      return { ok: false, message: "That email address doesn't look right." };
    }
    const kind = followKind(args.slug);
    if (kind === "firm" && !firmFollowOpen()) return { ok: false, message: "Law firms can't be followed yet." };
    if (kind === "h1b" && !h1bFollowOpen()) return { ok: false, message: "H-1B filings can't be followed yet." };
    if (kind === "court" && !courtFollowOpen()) return { ok: false, message: "Courts can't be followed yet." };
    if (kind === "jobs" && !jobsFollowOpen()) return { ok: false, message: "Open jobs can't be followed yet." };
    if (kind === "search" && !jobSearchOpen()) return { ok: false, message: "A search of open jobs can't be followed yet." };
    if (!SLUG_RE.test(followedSlug(args.slug))) {
      return { ok: false, message: `We don't know that ${kind === "court" ? "court" : "employer"}.` };
    }

    const ip = args.ip?.trim();
    if (ip && ip !== "unknown" && !args.fromQueue) {
      const perIp = await checkAndRecordRateLimit(ctx, ip, "employer_subscribe_ip", SUBSCRIBE_IP_LIMIT);
      if (!perIp.allowed) return { ok: false, message: connectionThrottleReply(perIp.resetInMs), throttled: true };
    }

    // Only open jobs keep to a title and a state, and only in the form each is kept in.
    const jobTitle = toldByJobsRun(kind) ? (jobTitleOf(args.jobTitle ?? "") ?? undefined) : undefined;
    const jobState = kind === "jobs" ? (jobStateOf(args.jobState ?? "") ?? undefined) : kind === "search" ? (searchPlaceOf(args.jobState ?? "") ?? undefined) : undefined;
    const jobSays = kind === "search" ? args.jobSays : undefined;
    // A search's key is its own picks, so it's made here and a caller's can't disagree with them.
    if (kind === "search" && !jobTitle && !jobState) return { ok: false, message: "Type a job title or pick a state." };
    const slug = kind === "search" ? jobSearchKey({ title: jobTitle, state: jobState, says: jobSays }) : args.slug;
    // Staged like the slug: what a confirmed follower gets changes only on their own click.
    const staged = {
      pendingSlug: slug,
      pendingName: args.employerName,
      pendingScope: followScope(args.scope),
      pendingJobTitle: jobTitle,
      pendingJobState: jobState,
      pendingJobSays: jobSays,
    };

    const existing = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email_slug", (q) => q.eq("email", email).eq("slug", slug))
      .first();
    const forThisAddress = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .take(MAX_EMPLOYERS_PER_ADDRESS + 1);
    const now = Date.now();
    // The owner of the inbox, signed in: staged and confirmed here, this follow alone.
    if (await ownProvedAccount(ctx, email, args.accountUserId)) {
      if (!existing && forThisAddress.length >= MAX_EMPLOYERS_PER_ADDRESS) {
        return { ok: false, message: `One address can follow ${MAX_EMPLOYERS_PER_ADDRESS}, and yours already does. Stop one to follow this.` };
      }
      const id = existing?._id ?? (await ctx.db.insert("employerAlerts", { email, slug, employerName: args.employerName, createdAt: now, source: args.source }));
      await ctx.db.patch(id, staged);
      const row = (await ctx.db.get(id)) as Doc<"employerAlerts">;
      await confirmRows(ctx, [row]);
      await ctx.scheduler.runAfter(0, internal.employerAlerts.seedTold, { email });
      await startTicked(ctx, email, args, args.source);
      return startedReply(`Following ${args.employerName} now. We'll email ${email}.`);
    }
    const lastSent = forThisAddress.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    if (lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS) {
      // No second email inside the ten minutes, and no lost request: held, and named by one follow-up when they
      // end (`followUpConfirmation`; the reasoning is in convex/caseAlerts.ts, where the same branch lives).
      const followed =
        existing !== null &&
        existing.pendingSlug === undefined &&
        existing.confirmedAt !== undefined &&
        existing.unsubscribedAt === undefined;
      // The same employer at the other size, or for other jobs, is a change worth holding; the same again is nothing new.
      const sameAsk = existing !== null && samePicks(existing.pendingSlug !== undefined ? stagedPicks(existing) : existing, { scope: args.scope, jobTitle, jobState, jobSays });
      const nothingNew = existing !== null && sameAsk && (followed || existing.pendingSlug !== undefined);
      const room = existing !== null || forThisAddress.length < MAX_EMPLOYERS_PER_ADDRESS;
      if (!nothingNew && room) {
        const scheduled = forThisAddress.some((r) => r.confirmationOwed === true);
        const owed = { ...staged, confirmationOwed: true };
        if (existing) await ctx.db.patch(existing._id, owed);
        else await ctx.db.insert("employerAlerts", { email, slug, employerName: args.employerName, createdAt: now, source: args.source, ...owed });
        if (!scheduled) {
          await ctx.scheduler.runAt(lastSent + CONFIRMATION_COOLDOWN_MS, internal.employerAlerts.followUpConfirmation, { email });
        }
      }
      return { ok: true, message: NEUTRAL_REPLY };
    }
    if (!existing && forThisAddress.length >= MAX_EMPLOYERS_PER_ADDRESS) {
      return { ok: true, message: NEUTRAL_REPLY };
    }

    // Charged BEFORE the write, so a full pool leaves no stamp for a retry to
    // trip over (see the note in convex/caseAlerts.ts). A full pool
    // queues the request (convex/confirmationQueue.ts).
    if (!args.fromQueue) {
      const budget = await admitConfirmation(ctx, "caseConfirm");
      if (!budget.allowed) {
        log.warn("confirmation can't send now (its pool or the day's count); queueing");
        return queueConfirmation(ctx, {
          kind: "employer",
          pool: "caseConfirm",
          email,
          args: replayArgs(args),
          resetInMs: budget.resetInMs,
        });
      }
    }

    if (existing) {
      await ctx.db.patch(existing._id, { ...staged, lastConfirmationSentAt: now });
    } else {
      await ctx.db.insert("employerAlerts", {
        email,
        slug,
        employerName: args.employerName,
        ...staged,
        createdAt: now,
        source: args.source,
        lastConfirmationSentAt: now,
      });
    }

    const includesNews = args.news === true;
    if (includesNews) await stageNewsFor(ctx, email, args.source);
    const includesNewsletter = args.newsletter === true;
    if (includesNewsletter) await stageNewsletterFor(ctx, email, args.source);

    await ctx.scheduler.runAfter(0, internal.employerAlerts.sendConfirmation, {
      email,
      slug,
      employerName: args.employerName,
      scope: staged.pendingScope,
      jobTitled: jobTitle !== undefined,
      jobState,
      jobSays,
      includesNews,
      includesNewsletter,
    });
    return { ok: true, message: NEUTRAL_REPLY };
  },
});

/** Times a follow-up waits for the cooldown or the day's confirmations to free before it gives up. */
const FOLLOW_UP_TRIES = 6;

/**
 * The one confirmation for every employer an address asked to follow inside another confirmation's ten minutes.
 * The twin of `followUpConfirmation` in convex/caseAlerts.ts: nothing when the first email's click already
 * confirmed them, else one charge, one email naming them all, and a bounded wait when the cooldown or the day's
 * confirmations aren't free.
 */
export const followUpConfirmation = internalMutation({
  args: { email: v.string(), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(MAX_EMPLOYERS_PER_ADDRESS);
    const owed = rows.filter((r) => r.confirmationOwed === true);
    const waiting = owed.filter((r) => r.pendingSlug !== undefined);
    for (const r of owed) {
      if (r.pendingSlug === undefined) await ctx.db.patch(r._id, { confirmationOwed: undefined });
    }
    if (waiting.length === 0) return null;

    const now = Date.now();
    const attempt = args.attempt ?? 0;
    const lastSent = rows.reduce((a, r) => Math.max(a, r.lastConfirmationSentAt ?? 0), 0);
    const inCooldown = lastSent > 0 && now - lastSent < CONFIRMATION_COOLDOWN_MS;
    const budget = inCooldown ? null : await admitConfirmation(ctx, "caseConfirm");
    if (inCooldown || !budget?.allowed) {
      if (attempt + 1 >= FOLLOW_UP_TRIES) {
        for (const r of waiting) await ctx.db.patch(r._id, { confirmationOwed: undefined });
        log.error("a follow-up confirmation gave up; the follows stay staged for a later click or sign-up", {
          employers: waiting.length,
        });
        return null;
      }
      const at = inCooldown ? lastSent + CONFIRMATION_COOLDOWN_MS : now + Math.min(budget?.resetInMs ?? MS_PER_HOUR, MS_PER_HOUR);
      await ctx.scheduler.runAt(at, internal.employerAlerts.followUpConfirmation, { email: args.email, attempt: attempt + 1 });
      return null;
    }

    for (const r of waiting) {
      await ctx.db.patch(r._id, { confirmationOwed: undefined, lastConfirmationSentAt: now });
    }
    const [first, ...rest] = [...waiting].sort((a, b) => (a.pendingName ?? a.employerName).localeCompare(b.pendingName ?? b.employerName));
    await ctx.scheduler.runAfter(0, internal.employerAlerts.sendConfirmation, {
      email: args.email,
      slug: first!.pendingSlug as string,
      employerName: first!.pendingName ?? first!.employerName,
      scope: followScope(first!.pendingScope),
      jobTitled: first!.pendingJobTitle !== undefined,
      jobState: first!.pendingJobState,
      jobSays: first!.pendingJobSays,
      also: rest.map((r) => ({
        slug: r.pendingSlug as string,
        name: r.pendingName ?? r.employerName,
        scope: followScope(r.pendingScope),
        jobTitled: r.pendingJobTitle !== undefined,
        jobState: r.pendingJobState,
        jobSays: r.pendingJobSays,
      })),
    });
    return null;
  },
});

export const clearConfirmationCooldown = internalMutation({
  args: { email: v.string(), slug: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email_slug", (q) => q.eq("email", args.email).eq("slug", args.slug))
      .first();
    if (row) await ctx.db.patch(row._id, { lastConfirmationSentAt: undefined });
    return null;
  },
});

export const sendConfirmation = internalAction({
  args: {
    email: v.string(),
    slug: v.string(),
    employerName: v.string(),
    /** Optional: a confirmation scheduled before the choice existed carries none. */
    scope: v.optional(scopeValidator),
    /** For open jobs: whether a title was typed (its words stay out of this email), and the state picked. */
    jobTitled: v.optional(v.boolean()),
    jobState: v.optional(v.string()),
    jobSays: v.optional(saysValidator),
    includesNews: v.optional(v.boolean()),
    includesNewsletter: v.optional(v.boolean()),
    /** Other employers the same click confirms, each named in the email (`followUpConfirmation`). */
    also: v.optional(v.array(v.object({ slug: v.string(), name: v.string(), scope: scopeValidator, jobTitled: v.optional(v.boolean()), jobState: v.optional(v.string()), jobSays: v.optional(saysValidator) }))),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const also = args.also ?? [];
    /** "Acme Corp (every case)": each of the others, with the size asked for when it's the bigger one. */
    const alsoNames = also.map((e) => {
      const its = followKind(e.slug);
      if (its === "jobs") return `${e.name} (new jobs${filterUnread({ titled: e.jobTitled === true, state: e.jobState })}, ${howOften(e.scope)} at most)`;
      if (its === "search") return `${searchWordsUnread({ titled: e.jobTitled === true, state: e.jobState, says: e.jobSays })} at every employer we read, ${howOften(e.scope)} at most`;
      return its === "h1b" ? `${e.name} (H-1B filings)` : e.scope === "each" ? `${e.name} (every case)` : e.name;
    });
    /** A failed send frees every row this email named, so asking again isn't swallowed. */
    const freeNamed = async () => {
      for (const slug of [args.slug, ...also.map((e) => e.slug)]) {
        await ctx.runMutation(internal.employerAlerts.clearConfirmationCooldown, { email: args.email, slug });
      }
    };
    try {
      const scope = followScope(args.scope);
      const kind = followKind(args.slug);
      const jobs = toldByJobsRun(kind) ? { titled: args.jobTitled === true, state: args.jobState, says: args.jobSays } : undefined;
      const token = await makeUnsubscribeToken(args.email, unsubscribeSecret(), "employer-confirm");
      const confirmUrl = actionUrl("/employer-alert/confirm", token);
      const html = await renderOrTextOnly(ctx, "employerAlerts.sendConfirmation.render", async () => {
        const { EmployerAlertConfirm } = await import("../src/emails/EmployerAlertConfirm");
        return EmployerAlertConfirm({
          employerName: args.employerName,
          confirmUrl,
          scope,
          kind,
          jobs,
          alsoEmployers: alsoNames,
          includesNews: args.includesNews === true,
          includesNewsletter: args.includesNewsletter === true,
        });
      });
      const result = await sendOrQueue(ctx, "employer-confirmation", getResend(), {
        from: FROM_EMAIL,
        to: args.email,
        subject: kind === "search" ? "Confirm: follow a search of open jobs on PERM Tracker" : `Confirm: follow ${args.employerName} on PERM Tracker`,
        html,
        text: [
          jobs
            ? kind === "search" ? searchAsked(jobs) : jobsAsked(args.employerName, jobs)
            : kind === "h1b"
            ? `You asked to follow H-1B filings by ${args.employerName} on PERM Tracker.`
            : kind === "court"
            ? `You asked to follow the ${args.employerName} on PERM Tracker.`
            : scope === "each"
            ? `You asked to follow ${args.employerName} on PERM Tracker, case by case.`
            : `You asked to follow ${args.employerName} on PERM Tracker.`,
          "",
          jobs ? (kind === "search" ? searchLimit(scope) : jobsLimit(scope)) : promiseOf(kind, scope),
          "",
          ...(alsoNames.length > 0 ? [`The same click also confirms your follow of: ${alsoNames.join(", ")}`, ""] : []),
          "Confirm here:",
          confirmUrl,
          "",
          ...(args.includesNews
            ? ["You also asked for occasional product news. The same click confirms that.", ""]
            : []),
          ...(args.includesNewsletter
            ? ["You also asked for the weekly digest. The same click confirms that.", ""]
            : []),
          "If you didn't ask for this, ignore this message. We'll send one reminder tomorrow, and nothing after that.",
          "",
          "PERM Tracker",
          followUrl(args.slug),
          TEXT_LEGAL_LINE,
        ].join("\n"),
      });
      if (result.error) {
        await recordError(
          ctx,
          "action",
          "employerAlerts.sendConfirmation",
          new Error(`Resend: ${result.error.name}: ${result.error.message}`),
        );
        await freeNamed();
      }
    } catch (error) {
      await recordError(ctx, "action", "employerAlerts.sendConfirmation", error);
      await freeNamed();
    }
    return null;
  },
});

// ============================================================================
// Confirm / unsubscribe
// ============================================================================

async function rowsForToken(
  ctx: MutationCtx,
  token: string,
  purpose: "employer-confirm" | "employer-unsubscribe",
): Promise<Doc<"employerAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), purpose);
  if (!email) return [];
  const rows: Doc<"employerAlerts">[] = [];
  // A stop reaches where the account's mail went, for the week after its email changed. A confirm never does.
  for (const at of purpose.endsWith("-unsubscribe") ? await stopsReach(ctx, email) : [email]) {
    rows.push(...(await ctx.db.query("employerAlerts").withIndex("by_email", (q) => q.eq("email", at)).take(MAX_EMPLOYERS_PER_ADDRESS)));
  }
  return rows;
}

/** Confirm what's staged on these rows: what a click does, and what an account's own proved request does at once. */
async function confirmRows(ctx: MutationCtx, all: Doc<"employerAlerts">[]) {
  // Kept apart, because one name can be confirmed for its H-1B filings while its PERM cases were followed before.
  const lists = () => ({ employers: [] as string[], everyCase: [] as string[], groups: [] as string[], firms: [] as string[], h1b: [] as string[], jobs: [] as string[], searches: [] as string[], courts: [] as string[], pages: [] as { href: string; label: string }[] });
  const confirmed = lists();
  const active = lists();
  const add = (to: ReturnType<typeof lists>, name: string, key: string, scope: FollowScope, picks: { jobTitle?: string; jobState?: string; jobSays?: SearchSays }) => {
    const kind = followKind(key);
    to.employers.push(name);
    const filter: JobFilter = { title: picks.jobTitle, state: picks.jobState, says: picks.jobSays };
    to.pages.push({ href: followUrl(key, filter), label: FOLLOW_PAGE_LABEL[kind] });
    if (kind === "jobs") return void to.jobs.push(jobsAt(name, scope, filter));
    if (kind === "search") return void to.searches.push(`${searchWords(filter)} at every employer we read, ${howOften(scope)} at most`);
    (kind === "firm" ? to.firms : kind === "h1b" ? to.h1b : kind === "court" ? to.courts : scope === "each" ? to.everyCase : to.groups).push(name);
  };
  const now = Date.now();
  for (const row of all) {
    // Only a fresh request stages a slug; a replayed link finds nothing to do.
    if (row.pendingSlug === undefined) {
      if (row.confirmedAt !== undefined && row.unsubscribedAt === undefined) {
        add(active, row.employerName, row.slug, followScope(row.scope), row);
      }
      continue;
    }
    const moved = row.slug !== row.pendingSlug;
    const scope = followScope(row.pendingScope);
    const name = row.pendingName ?? row.employerName;
    const picks = { jobTitle: row.pendingJobTitle, jobState: row.pendingJobState, jobSays: row.pendingJobSays };
    await ctx.db.patch(row._id, {
      confirmedAt: row.confirmedAt ?? now,
      slug: row.pendingSlug,
      employerName: name,
      scope,
      ...picks,
      ...NOTHING_STAGED,
      unsubscribedAt: undefined,
      followingFrom: easternDay(now),
      // What the page already showed them is not news: case moves and new jobs count from this click.
      caseToldThrough: now,
      ...(moved || row.unsubscribedAt !== undefined ? { toldMoves: [] } : {}),
    });
    await recordConsentAtConfirm(ctx, row.email);
    add(confirmed, name, row.pendingSlug, scope, picks);
  }
  return { confirmed, active };
}

export const confirmByToken = internalMutation({
  args: { token: v.string() },
  returns: v.union(
    // `already`: nothing was waiting and the address still follows these
    // employers (a repeat click on an old confirmation link). `everyCase`:
    // which of `employers` are followed case by case.
    v.object({
      email: v.string(),
      employers: v.array(v.string()),
      everyCase: v.array(v.string()),
      /** Which of `employers` are law firms. */
      firms: v.array(v.string()),
      /** Which are followed as a group, which for their H-1B filings (one name can be in both), and which are courts. */
      groups: v.array(v.string()),
      h1b: v.array(v.string()),
      /** Which are followed for their open jobs, each with what was picked and how often. */
      jobs: v.array(v.string()),
      /** The searches of open jobs followed, each in words. */
      searches: v.array(v.string()),
      courts: v.array(v.string()),
      /** Each one's page and its button's words, in the order of `employers`. */
      pages: v.array(v.object({ href: v.string(), label: v.string() })),
      already: v.optional(v.boolean()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "employer-confirm");
    const { confirmed, active } = await confirmRows(ctx, all);
    if (confirmed.employers.length === 0) {
      return active.employers.length > 0 ? { email: all[0]!.email, ...active, already: true as boolean | undefined } : null;
    }
    const email = all[0]!.email;
    // What the page already showed them is not news: mark today's moves told.
    await ctx.scheduler.runAfter(0, internal.employerAlerts.seedTold, { email });
    await ctx.runMutation(internal.emailPrefs.confirmNewsForEmail, { email });
    await ctx.runMutation(internal.emailPrefs.confirmNewsletterForEmail, { email });
    return { email, ...confirmed, already: undefined };
  },
});

/**
 * What a confirm link would make live, for the page that asks before it acts: the sizes staged for the token's
 * address, "firm" for a law firm, "h1b" for H-1B filings, "jobs" for open jobs and "court" for a court. Reads only; the GET that shows the page must not change anything.
 */
export const pendingForToken = internalQuery({
  args: { token: v.string() },
  returns: v.array(v.union(scopeValidator, v.literal("firm"), v.literal("h1b"), v.literal("court"), v.literal("jobs"), v.literal("search"))),
  handler: async (ctx, args) => {
    return (await stagedForToken(ctx, args.token)).map((r) => {
      const kind = followKind(r.pendingSlug!);
      return kind === "employer" ? followScope(r.pendingScope) : kind;
    });
  },
});

/** The follows a confirm link would make live. */
async function stagedForToken(ctx: Pick<QueryCtx, "db">, token: string): Promise<Doc<"employerAlerts">[]> {
  const email = await verifyUnsubscribeToken(token, unsubscribeSecret(), "employer-confirm");
  if (!email) return [];
  const rows = await ctx.db
    .query("employerAlerts")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(MAX_EMPLOYERS_PER_ADDRESS);
  return rows.filter((r) => r.pendingSlug !== undefined);
}

/**
 * The open jobs a confirm link would follow, each in one sentence with the title typed into the form: that page is the
 * first place its words appear, and only the address's own link opens it.
 */
export const pendingJobsForToken = internalQuery({
  args: { token: v.string() },
  returns: v.array(v.string()),
  handler: async (ctx, args) =>
    (await stagedForToken(ctx, args.token))
      .filter((r) => toldByJobsRun(followKind(r.pendingSlug!)))
      .map((r) => {
        const filter = { title: r.pendingJobTitle, state: r.pendingJobState, says: r.pendingJobSays };
        const scope = followScope(r.pendingScope);
        return followKind(r.pendingSlug!) === "search" ? searchPromiseFor(filter, scope) : jobsPromiseFor(r.pendingName ?? r.employerName, filter, scope);
      }),
});

export const unsubscribeByToken = internalMutation({
  args: { token: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const all = await rowsForToken(ctx, args.token, "employer-unsubscribe");
    if (all.length === 0) return false;
    const now = Date.now();
    for (const row of all) {
      if (row.unsubscribedAt !== undefined && row.pendingSlug === undefined) continue;
      await ctx.db.patch(row._id, followStopped(now));
    }
    for (const email of new Set(all.map((r) => r.email))) await dropQueued(ctx, email, "employer");
    return true;
  },
});

// ============================================================================
// The census doc
// ============================================================================

export async function readDoc(): Promise<EmployerStagesDoc | null> {
  const row = await one("SELECT json, computed_at FROM perm_docs WHERE key = ?", ["employer_stages"]);
  if (!row || typeof row.json !== "string") return null;
  return parseEmployerStagesDoc(row.json, Number(row.computed_at), Date.now());
}

/** The moves still news on `today`: dated inside the freshness window. */
export function freshMoves(doc: EmployerStagesDoc, today: string): Map<string, EmployerMove[]> {
  const floor = isoMinusDays(today, FRESH_DAYS);
  const bySlug = new Map<string, EmployerMove[]>();
  for (const m of employerMoves(doc)) {
    if (!m.slug || m.date < floor) continue;
    const list = bySlug.get(m.slug);
    if (list) list.push(m);
    else bySlug.set(m.slug, [m]);
  }
  return bySlug;
}

/** Which of an employer's fresh moves this follower has not heard. */
export function unheard(
  moves: EmployerMove[] | undefined,
  told: readonly string[] | undefined,
  followingFrom: string | undefined,
): EmployerMove[] {
  const heard = new Set(told ?? []);
  return (moves ?? []).filter((m) => !heard.has(m.key) && (!followingFrom || m.date >= followingFrom));
}

export const forSeeding = internalQuery({
  args: { email: v.string() },
  returns: v.array(v.object({ _id: v.id("employerAlerts"), slug: v.string(), toldMoves: v.optional(v.array(v.string())) })),
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email", (q) => q.eq("email", args.email))
      .take(MAX_EMPLOYERS_PER_ADDRESS);
    return rows
      .filter((r) => r.confirmedAt !== undefined && r.unsubscribedAt === undefined)
      .map((r) => ({ _id: r._id, slug: r.slug, toldMoves: r.toldMoves }));
  },
});

export const recordTold = internalMutation({
  args: {
    id: v.id("employerAlerts"),
    keys: v.array(v.string()),
    sent: v.boolean(),
    /** An "each" follow's new watermark: the newest case move this email carried. Never moves backwards. */
    caseToldThrough: v.optional(v.number()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row) return null;
    const merged = [...new Set([...(row.toldMoves ?? []), ...args.keys])].slice(-TOLD_CAP);
    const now = Date.now();
    await ctx.db.patch(args.id, {
      toldMoves: merged,
      lastCheckedAt: now,
      ...(args.caseToldThrough !== undefined
        ? { caseToldThrough: Math.max(row.caseToldThrough ?? 0, args.caseToldThrough) }
        : {}),
      ...(args.sent ? { lastAlertSentAt: now, alertCount: (row.alertCount ?? 0) + 1 } : {}),
    });
    return null;
  },
});

/**
 * DOL's newest quarterly PERM file we hold: its newest decision (`asOf`) and the quarter that day is in. The stamp is
 * written once the whole file is in, so a half-loaded quarter is never counted.
 */
async function permFile(): Promise<{ start: string; end: string; asOf: string } | null> {
  const row = await one("SELECT as_of FROM data_freshness WHERE dataset = 'perm-cases'", []);
  const asOf = typeof row?.as_of === "string" ? row.as_of : "";
  const quarter = quarterOf(asOf);
  return quarter ? { ...quarter, asOf } : null;
}

/** Each firm's results in the file's quarter, one index range a firm (idx_pc_att_dec). */
async function firmQuarters(slugs: string[], file: { start: string; end: string }): Promise<Map<string, FirmQuarter>> {
  const marks = placeholders(slugs.length);
  const out = new Map<string, FirmQuarter>();
  if (!marks) return out;
  const [rows] = await query([
    {
      sql: `SELECT attorney_slug AS slug, status, COUNT(*) AS n FROM perm_cases
             WHERE attorney_slug IN (${marks}) AND decision_date BETWEEN ? AND ? GROUP BY attorney_slug, status`,
      args: [...slugs, file.start, file.end],
    },
  ]);
  for (const r of rows ?? []) {
    const q = out.get(String(r.slug)) ?? { end: file.end, certified: 0, denied: 0, withdrawn: 0 };
    if (r.status === "certified" || r.status === "denied" || r.status === "withdrawn") q[r.status] += Number(r.n);
    out.set(String(r.slug), q);
  }
  return out;
}

/** The newest whole week our check of DOL's case service holds. The stamp moves only when a pass over the LCAs finishes. */
async function h1bWeek(): Promise<FilingWeek | null> {
  const row = await one("SELECT as_of FROM data_freshness WHERE dataset = 'lca-status'", []);
  return typeof row?.as_of === "string" ? filingWeek(row.as_of) : null;
}

/** Each employer's H-1B LCAs filed in the week, by job title: one index range a spelling (lca_case_status_emp). */
async function h1bJobs(slugs: string[], week: FilingWeek): Promise<Map<string, JobCount[]>> {
  const marks = placeholders(slugs.length);
  const out = new Map<string, JobCount[]>();
  if (!marks) return out;
  const [rows] = await query([
    {
      sql: `SELECT m.page_slug AS slug, COALESCE(s.job_title, '') AS title, COUNT(*) AS n
              FROM employer_page_map m
              CROSS JOIN lca_case_status s INDEXED BY lca_case_status_emp ON s.employer_slug = m.source_slug
             WHERE m.page_slug IN (${marks}) AND s.filing_date BETWEEN ? AND ? AND s.case_number LIKE 'I-200-%'
             GROUP BY m.page_slug, title`,
      args: [...slugs, week.start, week.end],
    },
  ]);
  for (const r of rows ?? []) {
    const list = out.get(String(r.slug)) ?? [];
    list.push({ title: String(r.title ?? "").trim().slice(0, TITLE_MAX), n: Number(r.n) });
    out.set(String(r.slug), list);
  }
  return out;
}

/** Each court's figures in EOIR's newest file, with its name, by its page's slug (perm_docs['eoir_courts']). */
export async function courtFigures(): Promise<Map<string, CourtFigures & { name: string }>> {
  const row = await one("SELECT json FROM perm_docs WHERE key = 'eoir_courts'", []);
  if (typeof row?.json !== "string") return new Map();
  const doc = JSON.parse(row.json) as EoirDoc;
  return new Map(shownCourts(doc).map((c) => [c.slug, { name: courtHeading(c), asOf: doc.as_of, pending: c.pending, median: c.median_days, fy: doc.fy }]));
}

/** Mark every current move told for a newly confirmed follow. */
export const seedTold = internalAction({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const followed = await ctx.runQuery(internal.employerAlerts.forSeeding, { email: args.email });
      const file = followed.some((r) => firmOfFollow(r.slug) !== null) ? await permFile() : null;
      const week = followed.some((r) => h1bOfFollow(r.slug) !== null) ? await h1bWeek() : null;
      const courts = followed.some((r) => courtOfFollow(r.slug) !== null) ? await courtFigures() : null;
      const doc = followed.some((r) => followKind(r.slug) === "employer") ? await readDoc() : null;
      const all = doc ? employerMoves(doc) : [];
      for (const row of followed) {
        const kind = followKind(row.slug);
        const court = kind === "court" ? courts?.get(followedSlug(row.slug)) : undefined;
        const keys =
          kind === "firm" ? (file ? [firmQuarterKey(file.end)] : [])
          : kind === "h1b" ? (week ? [h1bWeekKey(week.end)] : [])
          : kind === "court" ? (court ? [courtMonthKey(court)] : [])
          : all.filter((m) => m.slug === row.slug).map((m) => m.key);
        if (keys.length > 0) {
          await ctx.runMutation(internal.employerAlerts.recordTold, { id: row._id, keys, sent: false });
        }
      }
    } catch (error) {
      // `followingFrom` still keeps older moves out, so this degrades safely.
      await recordError(ctx, "action", "employerAlerts.seedTold", error);
    }
    return null;
  },
});

/**
 * The same for a browser notification or a Telegram follow of an employer, made just now: the moves the census holds
 * for it are told, silently, so the first one it hears is the next.
 */
export const seedChannelFollow = internalAction({
  args: { slug: v.string(), pushId: v.optional(v.id("employerPushAlerts")), telegramId: v.optional(v.id("telegramFollows")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const doc = await readDoc();
      if (!doc) return null;
      const keys = employerMoves(doc)
        .filter((m) => m.slug === args.slug)
        .map((m) => m.key);
      if (keys.length === 0) return null;
      if (args.pushId) await ctx.runMutation(internal.employerPushAlerts.seedTold, { id: args.pushId, keys });
      if (args.telegramId) await ctx.runMutation(internal.telegramAlerts.seedEmployerFollow, { id: args.telegramId, keys });
    } catch (error) {
      // The day it subscribed still keeps older moves out, so this degrades safely.
      await recordError(ctx, "action", "employerAlerts.seedChannelFollow", error);
    }
    return null;
  },
});

// ============================================================================
// The sweep
// ============================================================================

export const dueForCheck = internalQuery({
  args: { limit: v.number() },
  returns: v.array(
    v.object({
      _id: v.id("employerAlerts"),
      email: v.string(),
      slug: v.string(),
      employerName: v.string(),
      toldMoves: v.optional(v.array(v.string())),
      followingFrom: v.optional(v.string()),
      scope: scopeValidator,
      caseToldThrough: v.optional(v.number()),
      confirmedAt: v.number(),
    }),
  ),
  handler: async (ctx, args) => {
    const out: {
      _id: Id<"employerAlerts">;
      email: string;
      slug: string;
      employerName: string;
      toldMoves?: string[];
      followingFrom?: string;
      scope: FollowScope;
      caseToldThrough?: number;
      confirmedAt: number;
    }[] = [];
    for await (const row of ctx.db
      .query("employerAlerts")
      .withIndex("by_alert_sweep", (q) => q.eq("unsubscribedAt", undefined))) {
      // Open jobs are told by their own run, which stamps them itself.
      if (!row.confirmedAt || toldByJobsRun(followKind(row.slug))) continue;
      out.push({
        _id: row._id,
        email: row.email,
        slug: row.slug,
        employerName: row.employerName,
        toldMoves: row.toldMoves,
        followingFrom: row.followingFrom,
        scope: followScope(row.scope),
        caseToldThrough: row.caseToldThrough,
        confirmedAt: row.confirmedAt,
      });
      if (out.length >= args.limit) break;
    }
    return out;
  },
});

export const markChecked = internalMutation({
  args: { ids: v.array(v.id("employerAlerts")) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = Date.now();
    for (const id of args.ids) await ctx.db.patch(id, { lastCheckedAt: now });
    return null;
  },
});

export const claimAlertBudget = internalMutation({
  args: {
    want: v.number(),
    /** Emails of the day's pool this caller leaves for the others that share it. */
    leave: v.optional(v.number()),
  },
  returns: v.number(),
  handler: async (ctx, args) => {
    if (args.want <= 0) return 0;
    const state = await checkRateLimit(ctx, "all", CASE_ALERT_KEY, windowFor("caseAlert"));
    if (!state.allowed) {
      await noteRefusal(ctx, "caseAlert", args.want);
      return 0;
    }
    const granted = Math.min(args.want, Math.max(0, state.remaining + 1 - (args.leave ?? 0)));
    await noteRefusal(ctx, "caseAlert", args.want - granted);
    for (let i = 0; i < granted; i++) await recordRateLimitAttempt(ctx, "all", CASE_ALERT_KEY);
    return granted;
  },
});

/**
 * An employer-wide move as one alert line, on every channel: the day DOL worked, never the day the sweep recorded it
 * (the 4 AM pass records the evening before's work).
 */
export function groupMoveRows(news: readonly EmployerMove[]): { dateLabel: string; sentence: string; tone: Tone }[] {
  return news.map((m) => ({ dateLabel: workedLabel(m.worked, shortDate), sentence: m.sentence, tone: m.tone }));
}

/** A browser notification of an employer's moves: the email's subject line, its first move, and the employer's page. */
export function employerPush(a: { slug: string; employerName: string; rows: readonly { dateLabel: string; sentence: string }[] }): PushMessage {
  const first = a.rows[0];
  const lead = first ? `Recorded ${first.dateLabel}: ${first.sentence}.` : "Its PERM cases moved.";
  const more = a.rows.length > 1 ? ` And ${a.rows.length - 1} more.` : "";
  const body = `${lead}${more} Tap for every figure.`;
  return {
    title: employerSubject(a.employerName, a.rows),
    body: body.length <= 240 ? body : `${body.slice(0, 239).trimEnd()}…`,
    tag: `employer-${a.slug}`,
    url: employerUrl(a.slug),
  };
}

/** "Adobe Inc.: DOL put 215 of its cases on hold", inside an inbox line. */
export function employerSubject(name: string, moves: readonly { sentence: string }[]): string {
  const first = moves[0];
  if (!first) return `${name}: its PERM cases moved`;
  const lead = `${name}: ${first.sentence}`;
  if (moves.length === 1 && lead.length <= 78) return lead;
  const more = `${lead}, and ${moves.length - 1} more`;
  if (moves.length > 1 && more.length <= 78) return more;
  return `${name}: ${moves.length === 1 ? "a change" : `${moves.length} changes`} to its PERM cases`.slice(0, 78);
}

/** A follow's subject line. A count's is short whatever its sentence holds, so a long name or job title can't cut it mid-word. */
function followSubject(kind: MovedKind, name: string, rows: readonly { sentence: string }[], lcas: number): string {
  if (kind === "firm") return `${name}: its newest PERM results from DOL`.slice(0, 78);
  if (kind === "h1b") return `${formatInt(lcas)} new H-1B ${lcas === 1 ? "filing" : "filings"} by ${name}`.slice(0, 78);
  return employerSubject(name, rows);
}

/** Today's pending mix for one employer, from the census row, or null. */
function mixFor(doc: EmployerStagesDoc, slug: string) {
  const row = doc.employers.find((e) => e.slug === slug);
  if (!row) return null;
  const queue = row.byStatus[QUEUE_STATUS] ?? 0;
  const appeal = APPEAL_STATUSES.reduce((a, s) => a + (row.byStatus[s] ?? 0), 0);
  return {
    pending: row.pending,
    queue,
    appeal,
    review: row.pending - queue - appeal,
    held: row.byStatus[HOLD_STATUS] ?? 0,
  };
}

// ============================================================================
// Case by case: the "each" follow's read
// ============================================================================

type Tone = "good" | "bad" | "neutral";
/** A case under a move, as the email prints it. */
interface CaseLine {
  number: string;
  url: string;
  /** "Software Engineer, filed Mar 2025", or "" when DOL's record has neither. */
  note: string;
}
/** One line of an alert. An "each" follow's line carries the cases under it. */
interface AlertRow {
  dateLabel: string;
  sentence: string;
  tone: Tone;
  cases?: CaseLine[];
  /** Cases the line counts and doesn't list. */
  more?: number;
  /** The line in its parts, for a follow told from a count: what the email's heading says, and what goes under it. */
  told?: ToldInParts;
}

/**
 * The followed employers' case moves over the read window, by slug.
 *
 * Two statements in one round trip, both riding `case_events_recent`: the timestamps that are a catch-up write
 * (normally none), and every DOL-direct event in the window joined to its case and its employer's page. The second
 * is driven by the window, about 600 events a day once the lapsed certifications are left out, with three
 * primary-key probes each, and returns only the followed employers' rows (0.3 s over eight days, Nov 13 2026). The slug join is the sweep's own (`_slug_join` in ingest_case_status_direct.py).
 */
async function readCaseMoves(slugs: string[], now: number): Promise<Map<string, CaseMove[]>> {
  const marks = placeholders(slugs.length);
  if (!marks) return new Map();
  const since = now - CASE_MOVE_READ_DAYS * MS_PER_DAY;
  const [bulk, moved] = await query([
    {
      sql: "SELECT changed_at AS at FROM perm_case_events WHERE changed_at >= ? GROUP BY changed_at HAVING COUNT(*) > ?",
      args: [since, BULK_WRITE_ROWS],
    },
    {
      sql: `SELECT COALESCE(l.employer_slug, p.employer_slug) AS slug, e.case_number AS case_number,
                   e.changed_at AS at, e.from_status AS f, e.to_status AS t,
                   c.filing_date AS filed, c.job_title AS title
              FROM perm_case_events e
              JOIN perm_case_status c ON c.case_number = e.case_number
              LEFT JOIN perm_live_recent l ON l.case_number = e.case_number
              LEFT JOIN perm_cases p ON p.case_number = e.case_number
             WHERE e.changed_at >= ? AND e.source = ?
               AND NOT (e.from_status = ? AND e.to_status = ?)
               AND COALESCE(l.employer_slug, p.employer_slug) IN (${marks})
             ORDER BY e.changed_at DESC LIMIT ${CASE_MOVE_READ_CAP}`,
      args: [since, DIRECT_SOURCE, EXPIRY_FROM, EXPIRY_TO, ...slugs],
    },
  ]);
  const rows = moved ?? [];
  if (rows.length >= CASE_MOVE_READ_CAP) {
    log.warn("the case-move read reached its cap; the oldest moves in the window were left out", {
      cap: CASE_MOVE_READ_CAP,
    });
  }
  const text = (v: string | number | null | undefined) => (typeof v === "string" ? v : "");
  const parsed: CaseMoveRow[] = rows.map((r) => ({
    slug: text(r.slug),
    caseNumber: text(r.case_number),
    at: Number(r.at),
    from: text(r.f),
    to: text(r.t),
    filed: text(r.filed) || null,
    jobTitle: text(r.title).trim() || null,
  }));
  const bulkStamps = new Set((bulk ?? []).map((r) => Number(r.at)));
  const bySlug = new Map<string, CaseMove[]>();
  for (const m of realCaseMoves(parsed, bulkStamps)) {
    if (!Number.isFinite(m.at)) continue;
    const list = bySlug.get(m.slug);
    if (list) list.push(m);
    else bySlug.set(m.slug, [m]);
  }
  return bySlug;
}

/** A follower's unheard case moves as alert lines: one per day and kind of change, its cases beneath it. */
export function caseAlertRows(news: readonly CaseMove[]): AlertRow[] {
  const groups = groupCaseMoves(news);
  const shown = rowsShown(groups);
  return groups.map((g, i) => {
    const take = shown[i] ?? 0;
    return {
      dateLabel: shortDate(g.worked),
      sentence: g.sentence,
      tone: g.tone,
      cases: g.cases.slice(0, take).map((c) => ({
        number: c.caseNumber,
        url: caseUrl(c.caseNumber),
        note: [c.jobTitle ? c.jobTitle.slice(0, TITLE_MAX) : "", filedLabel(c.filed)].filter(Boolean).join(", "),
      })),
      more: g.n - take,
    };
  });
}

/** The plain-text lines for one alert line and the cases under it. */
function rowText(r: AlertRow): string[] {
  return [
    `  Recorded ${r.dateLabel}: ${r.sentence}.`,
    ...(r.cases ?? []).map((c) => `    ${c.number}${c.note ? ` (${c.note})` : ""}: ${c.url}`),
    ...(r.more && r.more > 0 ? [`    and ${r.more.toLocaleString("en-US")} more, listed on its page`] : []),
  ];
}

// ============================================================================
// The sweep
// ============================================================================

/**
 * Tell each follower what they have not heard: the employer-wide moves for a group follow, every case's change
 * for an "each" follow.
 *
 * Runs after the daily sweeps have written the census (see crons.ts). Reads
 * up to CHECK_BATCH_LIMIT follows least-recently-checked first, bumps every
 * one it looked at, builds at most ALERT_BATCH_LIMIT alerts under the shared
 * daily budget, and hands each to `deliverAlert`. A failed send leaves the
 * moves unheard so the next run tries again; a queued or sent one is told.
 *
 * A failed read of the event log is recorded and sends nothing: the "each" follows keep their watermarks, so the
 * next run asks for the same window, and the group follows still go.
 */
export const sweep = internalAction({
  args: {},
  returns: v.object({ checked: v.number(), sent: v.number(), queued: v.number(), failed: v.number() }),
  handler: async (ctx): Promise<{ checked: number; sent: number; queued: number; failed: number }> => {
    const doc = await readDoc().catch(async (error: unknown) => {
      await recordError(ctx, "action", "employerAlerts.sweep.read", error);
      return null;
    });
    if (!doc) return { checked: 0, sent: 0, queued: 0, failed: 0 };

    const due = await ctx.runQuery(internal.employerAlerts.dueForCheck, { limit: CHECK_BATCH_LIMIT + 1 });
    const batch = due.slice(0, CHECK_BATCH_LIMIT);
    let remaining = due.length > CHECK_BATCH_LIMIT;
    if (batch.length === 0) return { checked: 0, sent: 0, queued: 0, failed: 0 };

    const now = Date.now();
    const today = easternDay(now);
    const moves = freshMoves(doc, today);
    const eachSlugs = [...new Set(batch.filter((b) => b.scope === "each" && followKind(b.slug) === "employer").map((b) => b.slug))];
    // A failed read sends nothing and moves no watermark, so the next run asks for the same window again.
    const caseMoves = await readCaseMoves(eachSlugs, now).catch(async (error: unknown) => {
      await recordError(ctx, "action", "employerAlerts.sweep.caseMoves", error);
      return new Map<string, CaseMove[]>();
    });

    // The followed firms not yet told of the newest quarter. A failed read tells nobody and the next run asks again.
    let file: Awaited<ReturnType<typeof permFile>> = null;
    let quarters = new Map<string, FirmQuarter>();
    if (firmFollowOpen() && batch.some((b) => firmOfFollow(b.slug) !== null)) {
      try {
        file = await permFile();
        const owed = file ? batch.filter((b) => !(b.toldMoves ?? []).includes(firmQuarterKey(file!.end))) : [];
        const slugs = [...new Set(owed.flatMap((b) => firmOfFollow(b.slug) ?? []))];
        if (file) quarters = await firmQuarters(slugs, file);
      } catch (error) {
        await recordError(ctx, "action", "employerAlerts.sweep.firms", error);
      }
    }

    // The followed employers' H-1B filings in the newest whole week, for the follows not yet told of it. The same rule.
    let week: FilingWeek | null = null;
    let jobs = new Map<string, JobCount[]>();
    if (h1bFollowOpen() && batch.some((b) => h1bOfFollow(b.slug) !== null)) {
      try {
        const newest = await h1bWeek();
        const owed = newest ? batch.filter((b) => !(b.toldMoves ?? []).includes(h1bWeekKey(newest.end))) : [];
        if (newest) jobs = await h1bJobs([...new Set(owed.flatMap((b) => h1bOfFollow(b.slug) ?? []))], newest);
        week = newest;
      } catch (error) {
        await recordError(ctx, "action", "employerAlerts.sweep.h1b", error);
      }
    }

    // The followed courts' figures in EOIR's newest file. The same rule.
    let courts: Awaited<ReturnType<typeof courtFigures>> | null = null;
    if (courtFollowOpen() && batch.some((b) => courtOfFollow(b.slug) !== null)) {
      courts = await courtFigures().catch(async (error: unknown) => {
        await recordError(ctx, "action", "employerAlerts.sweep.courts", error);
        return null;
      });
    }

    type Due = (typeof batch)[number];
    const notices: { sub: Due; rows: AlertRow[]; keys: string[]; through?: number; subject?: string }[] = [];
    for (const sub of batch) {
      const firm = firmOfFollow(sub.slug);
      if (firm !== null) {
        if (!file) continue;
        const key = firmQuarterKey(file.end);
        const quarter = quarters.get(firm);
        const sentence = quarter ? firmQuarterSentence(quarter) : null;
        if (!(sub.toldMoves ?? []).some((k) => k.startsWith("firm|"))) {
          // The confirm click couldn't mark the file it already had: told now, silently, so an old quarter never goes out.
          await ctx.runMutation(internal.employerAlerts.recordTold, { id: sub._id, keys: [key], sent: false });
        } else if (sentence && !sub.toldMoves!.includes(key)) {
          notices.push({ sub, rows: [{ dateLabel: `through ${longDate(file.asOf)}`, sentence, tone: "neutral", told: firmQuarterTold(quarter!) ?? undefined }], keys: [key] });
        }
        continue;
      }
      const h1b = h1bOfFollow(sub.slug);
      if (h1b !== null) {
        if (!week) continue;
        const key = h1bWeekKey(week.end);
        const sentence = h1bWeekSentence(jobs.get(h1b) ?? []);
        if (!(sub.toldMoves ?? []).some((k) => k.startsWith("h1b|"))) {
          await ctx.runMutation(internal.employerAlerts.recordTold, { id: sub._id, keys: [key], sent: false });
        } else if (sentence && !sub.toldMoves!.includes(key)) {
          notices.push({ sub, rows: [{ dateLabel: weekWords(week), sentence, tone: "neutral", told: h1bWeekTold(jobs.get(h1b) ?? []) ?? undefined }], keys: [key] });
        }
        continue;
      }
      const court = courtOfFollow(sub.slug);
      if (court !== null) {
        const newest = courts?.get(court);
        if (!newest) continue;
        const was = lastToldCourt(sub.toldMoves);
        const sentence = was ? courtMoveSentence(was, newest) : null;
        const [head, rest] = (was && courtMoveParts(was, newest)) ?? [];
        if (!was) {
          await ctx.runMutation(internal.employerAlerts.recordTold, { id: sub._id, keys: [courtMonthKey(newest)], sent: false });
        } else if (sentence) {
          notices.push({ sub, rows: [{ dateLabel: longDate(newest.asOf), sentence, tone: "neutral", told: head ? { head, rest } : undefined }], keys: [courtMonthKey(newest)], subject: courtSubject(sub.employerName, was, newest) });
        }
        continue;
      }
      if (sub.scope === "each") {
        const news = unheardCaseMoves(caseMoves.get(sub.slug), sub.caseToldThrough, sub.confirmedAt, now);
        if (news.length > 0) notices.push({ sub, rows: caseAlertRows(news), keys: [], through: newestAt(news) });
        continue;
      }
      const news = unheard(moves.get(sub.slug), sub.toldMoves, sub.followingFrom);
      if (news.length > 0) {
        notices.push({
          sub,
          rows: groupMoveRows(news),
          keys: news.map((m) => m.key),
        });
      }
    }
    // When the day's pool runs short, an employer-wide move goes before one case's change. The sort is stable, so
    // each size keeps its least-recently-checked order.
    notices.sort((a, b) => Number(a.sub.scope === "each") - Number(b.sub.scope === "each"));

    await ctx.runMutation(internal.employerAlerts.markChecked, { ids: batch.map((b) => b._id) });
    if (notices.length === 0) return { checked: batch.length, sent: 0, queued: 0, failed: 0 };

    const granted = await ctx.runMutation(internal.employerAlerts.claimAlertBudget, {
      want: Math.min(notices.length, alertBatchLimit()),
    });
    if (granted < notices.length) remaining = true;
    if (granted === 0) {
      log.error("alert budget exhausted; employer alerts wait", { due: notices.length });
      return { checked: batch.length, sent: 0, queued: 0, failed: 0 };
    }

    let sent = 0;
    let queued = 0;
    let failed = 0;
    const asOf = longDate(doc.asOf);
    for (const { sub, rows, keys, through, subject } of notices.slice(0, granted)) {
      try {
        const token = await makeUnsubscribeToken(sub.email, unsubscribeSecret(), "employer-unsubscribe");
        const unsubUrl = actionUrl("/employer-alert/unsubscribe", token);
        const prefsUrl = await prefsLink(sub.email, unsubscribeSecret(), `employer:${sub._id}`);
        const url = followUrl(sub.slug);
        const kind = followKind(sub.slug) as MovedKind; // `dueForCheck` leaves open jobs to their own run
        const mix = kind === "employer" ? mixFor(doc, sub.slug) : null;
        const closing = COUNT_CLOSING[kind] ?? closingLine(sub.scope, asOf, mix !== null);
        const first = rows[0]!;
        const html = await renderOrTextOnly(ctx, "employerAlerts.sweep.render", async () => {
          const { EmployerMoved } = await import("../src/emails/EmployerMoved");
          return EmployerMoved({
            employerName: sub.employerName,
            employerUrl: url,
            moves: rows,
            mix,
            asOf,
            scope: sub.scope,
            kind,
            unsubscribeUrl: unsubUrl,
            prefsUrl,
          });
        });
        const result = await deliverAlert(ctx, {
          email: sub.email,
          kind: "employer",
          // An employer's own PERM moves go at once on the paid plan. What a firm, a court or its H-1B jobs add up to can wait.
          waits: kind !== "employer",
          ref: `employer:${sub._id}`,
          subject: subject ?? followSubject(kind, sub.employerName, rows, h1bTotal(jobs.get(h1bOfFollow(sub.slug) ?? "") ?? [])),
          html,
          text: [
            `${sub.employerName}, ${kind === "firm" ? "a law firm" : kind === "court" ? "a court" : "an employer"} you follow on PERM Tracker:`,
            "",
            ...(kind === "firm" ? [`  ${first.sentence}.`] : kind === "h1b" ? [`  Filed ${first.dateLabel}: ${first.sentence}.`] : kind === "court" ? [`  EOIR's file dated ${first.dateLabel}: ${first.sentence}.`] : rows.flatMap(rowText)),
            "",
            ...(mix
              ? [
                  `Its ${mix.pending.toLocaleString("en-US")} pending cases today: ${mix.held.toLocaleString("en-US")} on hold, ${(mix.review - mix.held).toLocaleString("en-US")} at RFI or other review, ${mix.appeal.toLocaleString("en-US")} under appeal, ${mix.queue.toLocaleString("en-US")} waiting for an analyst.`,
                  "",
                ]
              : []),
            closing,
            "",
            `Every figure for ${kind === "court" ? "the " : ""}${sub.employerName}: ${url}`,
            "",
            `Stop ${stopWords("and")} alerts: ${unsubUrl}`,
            `All your email settings: ${prefsUrl}`,
            "",
            "PERM Tracker",
            TEXT_LEGAL_LINE,
          ].join("\n"),
          listUnsubscribe: unsubUrl,
          summary: {
            title: sub.employerName,
            line: rows.length === 1 ? first.sentence : `${first.sentence}, and ${rows.length - 1} more`,
            url,
            tone: first.tone,
          },
        });
        if (result.status === "failed") {
          failed += 1;
          await recordError(ctx, "action", "employerAlerts.sweep", new Error(`Resend: ${result.error}`));
          continue;
        }
        await ctx.runMutation(internal.employerAlerts.recordTold, {
          id: sub._id,
          keys,
          sent: true,
          ...(through !== undefined ? { caseToldThrough: through } : {}),
        });
        if (result.status === "sent") sent += 1;
        else queued += 1;
      } catch (error) {
        failed += 1;
        await recordError(ctx, "action", "employerAlerts.sweep", error);
      }
    }

    if (remaining && sent + queued > 0) {
      await ctx.scheduler.runAfter(SWEEP_RESUME_DELAY_MS, internal.employerAlerts.sweep, {});
    }
    return { checked: batch.length, sent, queued, failed };
  },
});
