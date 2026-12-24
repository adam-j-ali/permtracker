/**
 * Reviews of PERM Tracker, collected on the site's own form since Oct 23 2026 (owner's call: Senja's free plan
 * hides every review past its 15th, deleted ones counted, so the reviews come to us instead).
 *
 * - A review waits for the owner (Admin > Reviews). Approval is never by stars (16 CFR 465.7(b)): the owner
 *   declines only with one of the reasons that rule allows, and the reason is kept. Approving or declining
 *   refreshes /reviews and the homepage (`/api/revalidate-reviews`).
 * - The public read (`listPublished`) carries approved reviews only, never an address, and never a review by
 *   someone who runs the site (`insider`, 16 CFR 465.5); those are kept, never shown or counted.
 * - Senja's form stays up for links already sent; `importFromSenja` copies anything new there into the same
 *   queue once a day, by Senja's id, so nothing is copied twice.
 * - Prefill: a signed-in reader's name and address (`prefillForMe`), or the address sealed into a link we sent
 *   (`reviewLinkFor`, opened by the `/review/prefill` route). A review sent with a valid link is marked `viaLink`.
 * - Nothing grows forever: the form takes at most GLOBAL_PER_DAY a day, and a declined review's words, name and
 *   address are deleted 90 days after the decision (`scrubDeclined`, daily); its rating and reason stay.
 *
 * Public-endpoint checklist: the write is an internal mutation behind the HTTP route (`/review/submit`), which
 * owns the shape, the size cap and the honeypot; the global daily budget is checked before anything is written,
 * and the per-address limit after it, before the insert. Every refusal and failure is logged with its reason and
 * no personal data; the owner hears of waiting reviews at most once a day.
 */

import { ConvexError, v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { getSecurityAlertEmail, requireAdmin } from "./lib/admin";
import { getCurrentUserId, getCurrentUserIdOrNull } from "./lib/auth";
import { rateLimiter } from "./rateLimitConfig";
import { getResend } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { createLogger } from "./lib/logging";
import { sendOwnerMail } from "./lib/ownerMail";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { DECLINE_NOTE_MAX } from "./lib/siteReview";
import { REVIEW_EDIT_OPEN } from "./lib/reviewEdit";
import { NOTE_KEYS_KEPT } from "./lib/reviewNoteKey";
import { REVIEW_LINK_TTL_MS, sealEmail } from "./lib/sealedEmail";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "./lib/time";
import { INSIDER_REVIEW_IDS, parseSenjaWidget, senjaTime } from "../src/lib/reviews/senjaParse";
import { reviewViaValidator, type ReviewVia } from "./lib/reviewSources";
import { tellLowScore } from "./lowScores";

const log = createLogger("SiteReviews");

/** Reviews the form takes from everyone together in a day; past it the form says so. */
export const GLOBAL_PER_DAY = 30;
/** Reviews one address may send in an hour. Convex sets the caller's address itself; a header can't fake it. */
export const IP_LIMIT = { limit: 5, windowMs: MS_PER_HOUR };
/** The same rating, name and words again within this is a double send, stored once. */
export const DUPLICATE_WINDOW_MS = 10 * MS_PER_MINUTE;
/** A declined review's words, name and address are deleted this long after the decision. */
export const DECLINED_KEEP_MS = 90 * MS_PER_DAY;
/** A private note can follow a rating of this many stars or fewer (the thanks screen asks what could be better). */
export const NOTE_UP_TO = 3;
/** How long after posting the reviewer can add that note; one note per review. */
export const NOTE_WINDOW_MS = 2 * MS_PER_HOUR;
/** A private note is deleted this long after it was written, whatever became of the review. */
export const NOTE_KEEP_MS = 90 * MS_PER_DAY;
/** How often one review's words can be changed. */
export const EDIT_LIMIT = { limit: 5, windowMs: MS_PER_HOUR };
/** The owner's "reviews are waiting" email: at most one a day. */
const NOTICE_LIMIT = { limit: 1, windowMs: MS_PER_DAY };
/**
 * How long the owner's "reviews waiting" email waits after a review is queued: well past the minute in which a mail
 * scanner opens every box of an alert email (alertRatings.BURST_MS). A scanner's first open queues a review that the
 * rest of its burst takes back, and an email sent at once named a review the admin page no longer had (Nov 19 2026).
 */
export const NOTICE_DELAY_MS = 5 * 60_000;
/** The most reviews the public read hands back; the page's rows hold the newest 36 and its full list 12 a page. */
const PUBLIC_READ = 500;
const ADMIN_READ = 100;
/** Declined reviews scrubbed per run; the daily run reschedules itself while a full batch remains. */
const SCRUB_BATCH = 200;

/** The Senja widget whose script carries the reviews left there (its id is in the widget's own public URL). */
export const SENJA_WIDGET_URL = "https://widget.senja.io/widget/3563db96-3a71-4d2a-b7e8-70550d4dd814/platform.js";

export const THANKS = "Thanks. Your review will show here once we've read it, usually within a day.";

const status = v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"));
const declineReason = v.union(
  v.literal("spam"),
  v.literal("abusive"),
  v.literal("personal"),
  v.literal("unrelated"),
  // The same person's review counted twice: a rule applied the same whatever the stars (16 CFR 465.7(b)).
  v.literal("duplicate"),
  v.literal("other"),
);


// ============================================================================
// The form
// ============================================================================

export const submit = internalMutation({
  args: {
    rating: v.number(),
    text: v.string(),
    name: v.string(),
    email: v.optional(v.string()),
    ip: v.string(),
    quick: v.boolean(),
    /** Sent with no answer from Cloudflare's check (lib/formCheck.ts). */
    unchecked: v.optional(v.boolean()),
    /** The address a valid sealed link opened to; the HTTP route checked it. */
    linkEmail: v.optional(v.string()),
    /** The key of the note token the route made for this browser (convex/lib/reviewNoteKey.ts); never the token. */
    noteKey: v.optional(v.string()),
    /** The key that lets this browser change the words later; sent by the route only while REVIEW_EDIT_OPEN. */
    editKey: v.optional(v.string()),
    /** Where the review was asked for (the form link's `from=`), checked by the route. */
    via: v.optional(reviewViaValidator),
  },
  returns: v.object({
    ok: v.boolean(),
    throttled: v.optional(v.boolean()),
    message: v.string(),
    /** The stored review, for the thanks screen's private note; only the browser that sent it is told. */
    reviewId: v.optional(v.string()),
    /** The note key was stored: the route hands this browser its token (only for NOTE_UP_TO stars or fewer). */
    noteAllowed: v.optional(v.boolean()),
    /** The edit key was stored: the route hands this browser its token. */
    editAllowed: v.optional(v.boolean()),
  }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const takesNote = args.noteKey !== undefined && args.rating <= NOTE_UP_TO;
    const sentFrom = args.email ?? args.linkEmail ?? null;
    let today = 0;
    for await (const row of ctx.db.query("siteReviews").withIndex("by_created", (q) => q.gte("createdAt", now - MS_PER_DAY))) {
      // The day's budget is the form's: ratings queued from alert emails and Senja copies don't use it up.
      if (row.source !== "site") continue;
      // A double send (a second tap, a retry after a dropped reply) is one review.
      if (
        row.createdAt >= now - DUPLICATE_WINDOW_MS &&
        row.rating === args.rating &&
        // A blank name was stored under its label, so without a name the address has to match too: two strangers'
        // nameless fives a minute apart are two reviews. With a name, two different addresses are two people
        // who share it.
        (args.name
          ? row.name === args.name && (row.email === undefined || sentFrom === null || row.email === sentFrom)
          : (row.name === ALERT_READER_NAME || row.name === ACCOUNT_READER_NAME || row.name === UNNAMED_REVIEWER) && (row.email ?? null) === sentFrom) &&
        row.text === args.text
      ) {
        log.info("duplicate review ignored", { rating: args.rating });
        // The browser may only have this reply (the first was dropped), so its token works too. Only the same words
        // prove it's the same sender: two people can send the same stars and first name with nothing written.
        const editAllowed = args.editKey !== undefined && args.text !== "";
        if (editAllowed) await ctx.db.patch(row._id, { editKeys: [...(row.editKeys ?? []), args.editKey!].slice(-NOTE_KEYS_KEPT) });
        const edits = editAllowed ? { editAllowed } : {};
        if (takesNote && row.privateNote === undefined) {
          await ctx.db.patch(row._id, { noteKeys: [...(row.noteKeys ?? []), args.noteKey!].slice(-NOTE_KEYS_KEPT) });
          return { ok: true, message: THANKS, reviewId: row._id, noteAllowed: true, ...edits };
        }
        return { ok: true, message: THANKS, reviewId: row._id, ...edits };
      }
      today += 1;
      if (today >= GLOBAL_PER_DAY) {
        log.warn("review refused: the day's budget is spent", { budget: GLOBAL_PER_DAY });
        return { ok: false, throttled: true, message: "The review form has taken all it can for today. Please try again tomorrow." };
      }
    }
    const perIp = await checkAndRecordRateLimit(ctx, args.ip, "site_review_ip", IP_LIMIT);
    if (!perIp.allowed) {
      log.warn("review refused: one address sent too many", { limit: IP_LIMIT.limit });
      return { ok: false, throttled: true, message: "That's a few reviews in a row. Please try again in an hour." };
    }
    const email = args.email ?? args.linkEmail;
    const viaLink = args.linkEmail !== undefined && email === args.linkEmail;
    const name = args.name || (await unnamedLabel(ctx, args.linkEmail, email, args.via));
    // The sealed link names the person we wrote to, whatever is typed in the box, so it's the one that ties this
    // review to their rating (Nov 2 2026: a typed or cleared address had left the two unlinked).
    const keyFrom = args.linkEmail ?? email;
    const raterKey = keyFrom ? await raterKeyFor(keyFrom) : undefined;
    const reviewId = await ctx.db.insert("siteReviews", {
      rating: args.rating,
      text: args.text,
      name,
      ...(email ? { email } : {}),
      ...(raterKey ? { raterKey } : {}),
      status: "pending",
      source: "site",
      ...(args.via ? { via: args.via } : {}),
      createdAt: now,
      ...(args.quick ? { quick: true } : {}),
      ...(args.unchecked ? { unchecked: true } : {}),
      ...(viaLink ? { viaLink: true } : {}),
      ...(takesNote ? { noteKeys: [args.noteKey!] } : {}),
      ...(args.editKey ? { editKeys: [args.editKey] } : {}),
    });
    log.info("review stored, waiting for the owner", { rating: args.rating, hasText: args.text.length > 0, quick: args.quick, viaLink });
    if (raterKey) await supersedeRatings(ctx, raterKey, reviewId);
    await noteWaiting(ctx);
    await tellLowScore(ctx, args.rating, { review: reviewId });
    return { ok: true, message: THANKS, reviewId, ...(takesNote ? { noteAllowed: true } : {}), ...(args.editKey ? { editAllowed: true } : {}) };
  },
});

/**
 * A private note after a low rating: what could be better. One per review, within NOTE_WINDOW_MS of posting, only
 * for NOTE_UP_TO stars or fewer, and only with the note token the review's own reply carried (its key, `noteKey`,
 * one of the review's `noteKeys`): the review's id alone is not enough (Nov 4 2026). The route has already checked
 * and tidied the words (checkNote) and turned the token into its key (convex/lib/reviewNoteKey.ts).
 */
export const addNote = internalMutation({
  args: { reviewId: v.string(), note: v.string(), noteKey: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string() }),
  handler: async (ctx, { reviewId, note, noteKey }) => {
    const id = ctx.db.normalizeId("siteReviews", reviewId);
    const row = id ? await ctx.db.get(id) : null;
    const now = Date.now();
    if (!row || row.source !== "site") {
      log.warn("review note refused: no such review");
      return { ok: false, message: "That review couldn't be found. Write to support@permtracker.app instead." };
    }
    if (!(row.noteKeys ?? []).includes(noteKey)) {
      log.warn("review note refused: not the token this review's reply carried", { hasKeys: row.noteKeys !== undefined });
      return { ok: false, message: "A note can't be added to this review any more. Write to support@permtracker.app instead." };
    }
    if (row.rating > NOTE_UP_TO || row.privateNote !== undefined || now - row.createdAt > NOTE_WINDOW_MS) {
      log.warn("review note refused", { rating: row.rating, hasNote: row.privateNote !== undefined, ageMs: now - row.createdAt });
      return { ok: false, message: "A note can't be added to this review any more. Write to support@permtracker.app instead." };
    }
    await ctx.db.patch(row._id, { privateNote: note, privateNoteAt: now });
    await tellLowScore(ctx, row.rating, { review: row._id });
    log.info("private note added to a review", { rating: row.rating, length: note.length });
    return { ok: true, message: "Thank you. Only we read this." };
  },
});

const CANT_EDIT = "This review can't be changed here any more. Write to support@permtracker.app instead.";

/** The review a browser's own edit key opens, while its words can still change; null for anything else. */
async function editable(ctx: QueryCtx, reviewId: string, editKey: string): Promise<Doc<"siteReviews"> | null> {
  if (!REVIEW_EDIT_OPEN) return null;
  const id = ctx.db.normalizeId("siteReviews", reviewId);
  const row = id ? await ctx.db.get(id) : null;
  if (!row || row.source !== "site" || !(row.editKeys ?? []).includes(editKey)) return null;
  // A declined review stays decided: changing it would put it back in the queue without end.
  return row.status === "declined" ? null : row;
}

/** A review's own words, for the browser that sent it: the newest it wrote, and whether they wait to be read. */
export const readMine = internalQuery({
  args: { reviewId: v.string(), editKey: v.string() },
  returns: v.union(v.null(), v.object({ rating: v.number(), text: v.string(), shown: v.boolean(), waiting: v.boolean() })),
  handler: async (ctx, { reviewId, editKey }) => {
    const row = await editable(ctx, reviewId, editKey);
    if (!row) return null;
    return {
      rating: row.rating,
      text: row.editText ?? row.text,
      shown: isShown(row),
      waiting: row.status === "pending" || row.editText !== undefined,
    };
  },
});

/**
 * Change the words of a review already sent, with the token its own browser was given. A review still waiting takes
 * the new words and goes on waiting. One already shown keeps its approved words on the site, and the new ones wait
 * beside them for the owner (`approveEdit`, `declineEdit`). The stars and the name don't change. The route has
 * already checked and tidied the words (checkReview).
 */
export const editWords = internalMutation({
  args: { reviewId: v.string(), text: v.string(), editKey: v.string() },
  returns: v.object({ ok: v.boolean(), message: v.string(), throttled: v.optional(v.boolean()) }),
  handler: async (ctx, { reviewId, text, editKey }) => {
    const row = await editable(ctx, reviewId, editKey);
    if (!row) {
      log.warn("review edit refused: no such review, not its key, or already declined");
      return { ok: false, message: CANT_EDIT };
    }
    const shown = row.status === "approved";
    const saved = shown ? "Thank you. Your new words will show once we've read them. Until then the ones you wrote before stay." : THANKS;
    if ((row.editText ?? row.text) === text) return { ok: true, message: saved };
    const limit = await checkAndRecordRateLimit(ctx, row._id, "site_review_edit", EDIT_LIMIT);
    if (!limit.allowed) return { ok: false, throttled: true, message: "That's a few changes in a row. Please try again in an hour." };
    if (!shown) {
      await ctx.db.patch(row._id, { text });
    } else if (text === row.text) {
      // Back to the words already shown: nothing is left to read.
      await ctx.db.patch(row._id, { editText: undefined, editAt: undefined });
    } else {
      await ctx.db.patch(row._id, { editText: text, editAt: Date.now() });
    }
    log.info("review words changed, waiting for the owner", { shown, hasText: text.length > 0 });
    if (!shown || text !== row.text) await noteWaiting(ctx);
    return { ok: true, message: text === row.text ? "Your review stays as it was." : saved };
  },
});

/** A review the site shows and counts: approved, and not by someone who runs it. */
const isShown = (r: Pick<Doc<"siteReviews">, "status" | "insider">) => r.status === "approved" && r.insider !== true;

/** Every shown review counted from the table: for a missing tally, and to check one. Bounded by the read limit. */
async function countShown(ctx: QueryCtx): Promise<number[]> {
  const stars = [0, 0, 0, 0, 0];
  for await (const r of ctx.db.query("siteReviews").withIndex("by_status_created", (q) => q.eq("status", "approved"))) {
    if (r.insider !== true && r.rating >= 1 && r.rating <= 5) stars[r.rating - 1]! += 1;
  }
  return stars;
}

/**
 * Move one shown review from one star count to another. A missing tally is made from the table, which
 * already holds the new score, so it's made once and not moved again: two `adjustTally` calls there
 * would count the review twice.
 */
async function moveInTally(ctx: MutationCtx, from: number, to: number): Promise<void> {
  const row = await ctx.db.query("siteReviewTally").withIndex("by_key", (q) => q.eq("key", "shown")).unique();
  if (!row) {
    await ctx.db.insert("siteReviewTally", { key: "shown", stars: await countShown(ctx), updatedAt: Date.now() });
    return;
  }
  const stars = [...row.stars];
  if (from >= 1 && from <= 5) stars[from - 1] = Math.max(0, (stars[from - 1] ?? 0) - 1);
  if (to >= 1 && to <= 5) stars[to - 1] = (stars[to - 1] ?? 0) + 1;
  await ctx.db.patch(row._id, { stars, updatedAt: Date.now() });
}

/** Move one review into or out of the tally. A missing tally is first made from the table, so it starts right. */
async function adjustTally(ctx: MutationCtx, rating: number, delta: 1 | -1): Promise<void> {
  if (rating < 1 || rating > 5) return;
  const row = await ctx.db.query("siteReviewTally").withIndex("by_key", (q) => q.eq("key", "shown")).unique();
  if (!row) {
    // Counted after the change was written, so the fresh count already includes it.
    await ctx.db.insert("siteReviewTally", { key: "shown", stars: await countShown(ctx), updatedAt: Date.now() });
    return;
  }
  const stars = [...row.stars];
  stars[rating - 1] = Math.max(0, (stars[rating - 1] ?? 0) + delta);
  await ctx.db.patch(row._id, { stars, updatedAt: Date.now() });
}

/**
 * Tell the owner reviews wait, once the scanner's minute has passed (NOTICE_DELAY_MS). The once-a-day limit is charged
 * when the email is about to go (`chargeNotice`), so a notice whose review a scanner took back spends nothing.
 */
async function noteWaiting(ctx: MutationCtx): Promise<void> {
  await ctx.scheduler.runAfter(NOTICE_DELAY_MS, internal.siteReviews.notifyOwner, {});
}

/** Spend the day's one owner notice; false when it's spent. Charged just before the send it guards. */
export const chargeNotice = internalMutation({
  args: {},
  returns: v.boolean(),
  handler: async (ctx) => (await checkAndRecordRateLimit(ctx, "admin", "site_review_notice", NOTICE_LIMIT)).allowed,
});

/**
 * A written review takes the place of the same person's waiting rating in the queue: one person counts once, and
 * the owner reads one entry. A rating already shown stays shown until the words are approved (`approve` deletes it
 * then), so the person is never counted zero times while their review waits.
 */
async function supersedeRatings(ctx: MutationCtx, raterKey: string, reviewId: Id<"siteReviews">): Promise<void> {
  const rows = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", raterKey)).take(20);
  for (const r of rows) {
    if (r.source === "alert" && r.status === "pending" && r.supersededBy === undefined) {
      await ctx.db.patch(r._id, { supersededBy: reviewId });
      log.info("waiting rating replaced by the same person's written review", { rating: r.rating });
    }
  }
}

/** The written review was declined or deleted: the rating it replaced waits again. */
async function releaseRatings(ctx: MutationCtx, review: Doc<"siteReviews">): Promise<void> {
  if (!review.raterKey) return;
  const rows = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", review.raterKey)).take(20);
  for (const r of rows) {
    if (r.supersededBy === review._id) await ctx.db.patch(r._id, { supersededBy: undefined });
  }
}

// ============================================================================
// Ratings from the alert email
// ============================================================================

/** The name a rating from an alert email shows under: no person is named, ever. */
export const ALERT_READER_NAME = "Case alert reader";

/** The name a review left without one shows under when we don't know where the reviewer came from. */
export const UNNAMED_REVIEWER = "Anonymous";

/** The name a tap from the welcome email or the app shows under: someone with an account, never named. */
export const ACCOUNT_READER_NAME = "PERM Tracker user";

/** The asks a person with an account answers (their name for a stars-only rating is ACCOUNT_READER_NAME). */
const ACCOUNT_ASKS: ReadonlySet<string> = new Set(["welcome-email", "app", "weekly-email"]);

/**
 * The label for a review sent without a name (the owner's call, Nov 2 2026): someone who came through an alert email's link,
 * or who watches a case at the address they gave, is a case alert reader; anyone else is anonymous.
 */
async function unnamedLabel(ctx: MutationCtx, linkEmail: string | undefined, email: string | undefined, via?: string): Promise<string> {
  if (linkEmail) return via && ACCOUNT_ASKS.has(via) ? ACCOUNT_READER_NAME : ALERT_READER_NAME;
  if (email) {
    const watch = await ctx.db
      .query("caseStatusAlerts")
      .withIndex("by_email", (q) => q.eq("email", email))
      .first();
    if (watch?.confirmedAt) return ALERT_READER_NAME;
  }
  return UNNAMED_REVIEWER;
}

/** One key per address, sha256 of it lowercased: where a rating and a written review from one person meet. */
export async function raterKeyFor(email: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email.trim().toLowerCase()));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * A rating tapped in a case's last alert becomes a review waiting for the owner (owner's call, Oct 31 2026): stars
 * only, shown once approved as "Case alert reader" with the month, never a name, address or case. Every score
 * counts the same, 1 to 5. One per address: several cases share it, with the newest score, and an address that
 * already left a written review isn't queued at all, so one person counts once. A declined row stays declined.
 */
export async function queueAlertRating(
  ctx: MutationCtx,
  args: { email: string; score: number; at: number; ratingId?: Id<"alertRatings">; from?: ReviewVia },
): Promise<void> {
  if (!Number.isInteger(args.score) || args.score < 1 || args.score > 5) return;
  const raterKey = await raterKeyFor(args.email);
  const rows = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", raterKey)).take(20);
  if (rows.some((r) => r.source === "site")) return;
  const mine = rows.find((r) => r.source === "alert");
  if (!mine) {
    const queued = await ctx.db.insert("siteReviews", {
      rating: args.score,
      text: "",
      name: args.from && ACCOUNT_ASKS.has(args.from) ? ACCOUNT_READER_NAME : ALERT_READER_NAME,
      status: "pending",
      source: "alert",
      raterKey,
      ...(args.ratingId ? { ratingId: args.ratingId } : {}),
      via: args.from ?? "alert-email",
      createdAt: args.at,
    });
    log.info("alert rating queued as a review", { rating: args.score });
    await noteWaiting(ctx);
    await tellLowScore(ctx, args.score, { review: queued });
    return;
  }
  // The newest rating is the one the admin page names.
  if (args.ratingId && mine.ratingId !== args.ratingId) await ctx.db.patch(mine._id, { ratingId: args.ratingId });
  if (mine.rating === args.score || mine.status === "declined") return;
  await ctx.db.patch(mine._id, { rating: args.score });
  await tellLowScore(ctx, args.score, { review: mine._id });
  if (isShown(mine)) {
    await moveInTally(ctx, mine.rating, args.score);
    await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
  }
}

/**
 * A rating tapped in the welcome email (through the review link's page) or in the app: kept at once as a stars-only
 * review, exactly as an alert email's tap is (queueAlertRating): one per person, the newest pick kept, and replaced by
 * the same person's written review (supersedeRatings). A connection taps at most TAP_LIMIT times an hour.
 */
const TAP_LIMIT = { limit: 30, windowMs: MS_PER_HOUR };

export const recordTap = internalMutation({
  args: { email: v.string(), score: v.number(), via: reviewViaValidator, ip: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const allowed = await checkAndRecordRateLimit(ctx, args.ip, "review_tap_ip", TAP_LIMIT);
    if (!allowed.allowed) return null;
    await queueAlertRating(ctx, { email: args.email, score: args.score, at: Date.now(), from: args.via });
    return null;
  },
});

/** The app's own rating boxes: the signed-in account's address ties the tap to its later review. */
export const tapFromApp = mutation({
  args: { rating: v.number() },
  returns: v.null(),
  handler: async (ctx, { rating }) => {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return null;
    const userId = await getCurrentUserId(ctx);
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const user = await ctx.db.get(userId);
    if (!user?.email) return null;
    await queueAlertRating(ctx, { email: user.email, score: rating, at: Date.now(), from: "app" });
    return null;
  },
});

/**
 * What the app needs before it asks for a rating (src/lib/reviews/whenToAsk.ts): when the account was made, and
 * whether its address has already rated or reviewed, by the form, an email's boxes or the app's. A rating tapped in
 * Telegram is kept with no person on it, as the Privacy Policy says, so it can't be counted here. Null when nobody is
 * signed in, there's no address to count a rating by, or the account is being deleted.
 */
export const askState = query({
  args: {},
  returns: v.union(v.null(), v.object({ since: v.number(), rated: v.boolean() })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    if (!user?.email) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (profile?.deletedAt !== undefined) return null;
    const raterKey = await raterKeyFor(user.email);
    const row = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", raterKey)).first();
    return { since: user._creationTime, rated: row !== null };
  },
});

/**
 * A rating that a scanner's burst voided takes back the waiting review its first open queued. Only a review still
 * pending for that very rating goes: one the owner already decided, or one a newer rating took over, stays.
 */
export async function withdrawAlertRating(
  ctx: MutationCtx,
  args: { email: string; ratingId: Id<"alertRatings"> },
): Promise<void> {
  const raterKey = await raterKeyFor(args.email);
  const rows = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", raterKey)).take(20);
  for (const r of rows) {
    if (r.source === "alert" && r.status === "pending" && r.ratingId === args.ratingId) {
      await ctx.db.delete(r._id);
      log.info("a waiting rating was a mail scanner's, so it was taken back", { rating: r.rating });
    }
  }
}

// ============================================================================
// Prefill
// ============================================================================

/** A first name to greet with, from an account's full name; null when there's nothing usable. */
function firstName(full: string | undefined): string | null {
  const first = (full ?? "").trim().split(/\s+/)[0] ?? "";
  return first.length > 0 && first.length <= 80 ? first : null;
}

/** The signed-in reader's name and address, to fill the form. Null when no one is signed in. */
export const prefillForMe = query({
  args: {},
  returns: v.union(v.null(), v.object({ name: v.optional(v.string()), email: v.optional(v.string()) })),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const user = await ctx.db.get(userId);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    const name = firstName(profile?.fullName ?? user?.name);
    return { ...(name ? { name } : {}), ...(user?.email ? { email: user.email } : {}) };
  },
});

/** A first name for an address that has an account, for a sealed link's prefill. */
export const nameForEmail = internalQuery({
  args: { email: v.string() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { email }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("email", (q) => q.eq("email", email))
      .first();
    if (!user) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", user._id))
      .first();
    return firstName(profile?.fullName ?? user.name);
  },
});

/**
 * The review form's address for someone we're writing to: their address sealed into the link (never readable in
 * it), and the stars they gave already picked when there are some. Plain form link when the secret is missing.
 */
export async function reviewLinkFor(email: string, rating?: number, from?: ReviewVia): Promise<string> {
  const stars =
    (rating !== undefined && Number.isInteger(rating) && rating >= 1 && rating <= 5 ? `rating=${rating}&` : "") +
    (from ? `from=${from}&` : "");
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) {
    log.warn("UNSUBSCRIBE_SECRET isn't set; review links go out without the address prefill", {});
    return `${SITE_URL}/reviews${stars ? `?${stars.slice(0, -1)}` : ""}#write`;
  }
  const t = await sealEmail(email, secret, Date.now() + REVIEW_LINK_TTL_MS);
  return `${SITE_URL}/reviews?${stars}t=${encodeURIComponent(t)}#write`;
}

// ============================================================================
// The public read
// ============================================================================

const publicReview = v.object({
  id: v.string(),
  rating: v.number(),
  text: v.string(),
  name: v.string(),
  createdAt: v.number(),
  /** A rating from an alert email: the card says so and shows the month alone. */
  viaAlert: v.optional(v.boolean()),
});

const toPublic = (r: Doc<"siteReviews">) => ({
  id: r._id as string,
  rating: r.rating,
  text: r.text,
  name: r.name,
  createdAt: r.createdAt,
  ...(r.source === "alert" ? { viaAlert: true } : {}),
});

/** Approved reviews by people outside the team, newest first. No address ever leaves here. */
export const listPublished = query({
  args: {},
  returns: v.array(publicReview),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("siteReviews")
      .withIndex("by_status_created", (q) => q.eq("status", "approved"))
      .order("desc")
      .take(PUBLIC_READ);
    return rows.filter((r) => r.insider !== true).map(toPublic);
  },
});

/** How many older reviews one "Show older reviews" press loads. */
export const OLDER_PAGE = 100;

/**
 * Shown reviews older than a moment, newest first, a page at a time: the way past the newest PUBLIC_READ, however
 * many there are. `more` says whether another page waits. Public, and the same fields as listPublished.
 */
export const listOlder = query({
  args: { before: v.number() },
  returns: v.object({ reviews: v.array(publicReview), more: v.boolean() }),
  handler: async (ctx, { before }) => {
    const rows = await ctx.db
      .query("siteReviews")
      .withIndex("by_status_created", (q) => q.eq("status", "approved").lt("createdAt", before))
      .order("desc")
      .take(OLDER_PAGE + 1);
    const shown = rows.slice(0, OLDER_PAGE).filter((r) => r.insider !== true);
    return {
      reviews: shown.map(toPublic),
      more: rows.length > OLDER_PAGE,
    };
  },
});

/**
 * How many reviews the site shows, by stars (index 0 is one star), and whether that's the kept tally (`exact`) or
 * a count of the table made because no tally exists yet. Public: counts only, nothing about any reviewer.
 */
export const publicTally = query({
  args: {},
  returns: v.object({ stars: v.array(v.number()), exact: v.boolean() }),
  handler: async (ctx) => {
    const row = await ctx.db.query("siteReviewTally").withIndex("by_key", (q) => q.eq("key", "shown")).unique();
    if (row) return { stars: row.stars, exact: true };
    return { stars: await countShown(ctx), exact: false };
  },
});

/** Make the tally from the table (when it's missing, or to correct it), and say whether it had drifted. */
export const rebuildTally = internalMutation({
  args: {},
  returns: v.object({ stars: v.array(v.number()), drifted: v.boolean() }),
  handler: async (ctx) => {
    const stars = await countShown(ctx);
    const row = await ctx.db.query("siteReviewTally").withIndex("by_key", (q) => q.eq("key", "shown")).unique();
    const drifted = row !== null && row.stars.some((n, i) => n !== stars[i]);
    if (row) await ctx.db.patch(row._id, { stars, updatedAt: Date.now() });
    else await ctx.db.insert("siteReviewTally", { key: "shown", stars, updatedAt: Date.now() });
    if (drifted) log.warn("review tally had drifted from the table; rebuilt", { kept: row?.stars, counted: stars });
    return { stars, drifted };
  },
});

// ============================================================================
// The owner
// ============================================================================

const adminReview = v.object({
  _id: v.id("siteReviews"),
  rating: v.number(),
  text: v.string(),
  name: v.string(),
  email: v.optional(v.string()),
  status,
  source: v.union(v.literal("site"), v.literal("senja"), v.literal("alert")),
  via: v.optional(reviewViaValidator),
  insider: v.boolean(),
  /** The address watches a case on the site: a sign the reviewer is a real user, never shown publicly. */
  watchesCase: v.boolean(),
  quick: v.boolean(),
  unchecked: v.boolean(),
  viaLink: v.boolean(),
  declineReason: v.optional(declineReason),
  declineNote: v.optional(v.string()),
  scrubbed: v.boolean(),
  /** What the reviewer said could be better, after a low rating; private, never shown with the review. */
  privateNote: v.optional(v.string()),
  /** Who tapped an alert review's stars, from its rating: for the owner only, never shown publicly. */
  rater: v.optional(v.object({ email: v.string(), caseNumber: v.string() })),
  /** On a written review: the same person's rating it took the place of in the queue. */
  replaces: v.optional(v.object({ rating: v.number(), createdAt: v.number() })),
  /**
   * On a written review that came with no address: a rating with the same stars within SAME_PERSON_WINDOW_MS,
   * perhaps the same person on another browser. The owner decides with Merge; nothing is joined on a guess.
   */
  maybeSameAs: v.optional(v.object({ id: v.id("siteReviews"), rating: v.number(), createdAt: v.number(), minutes: v.number() })),
  /** New words for a shown review, waiting to be read; the approved ones stay in `text` until then. */
  edit: v.optional(v.object({ text: v.string(), at: v.number() })),
  createdAt: v.number(),
  reviewedAt: v.optional(v.number()),
});

/** Waiting reviews (oldest first) and the newest decided ones. SECURITY: requireAdmin; rows carry addresses. */
export const listForAdmin = query({
  args: {},
  returns: v.object({ waiting: v.array(adminReview), decided: v.array(adminReview) }),
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const shape = async (r: Doc<"siteReviews">) => {
      const rating = r.source === "alert" && r.ratingId ? await ctx.db.get(r.ratingId) : null;
      const watcher = r.email
        ? await ctx.db
            .query("caseStatusAlerts")
            .withIndex("by_email", (q) => q.eq("email", r.email!))
            .first()
        : null;
      return {
        _id: r._id,
        rating: r.rating,
        text: r.text,
        name: r.name,
        ...(r.email ? { email: r.email } : {}),
        status: r.status,
        source: r.source,
        ...(r.via ? { via: r.via } : {}),
        insider: r.insider === true,
        // A rating from an alert email can only come from an address that watched a case.
        watchesCase: r.source === "alert" || (watcher !== null && watcher.confirmedAt !== undefined),
        quick: r.quick === true,
        unchecked: r.unchecked === true,
        viaLink: r.viaLink === true,
        ...(r.declineReason ? { declineReason: r.declineReason } : {}),
        ...(r.declineNote ? { declineNote: r.declineNote } : {}),
        ...(r.privateNote ? { privateNote: r.privateNote } : {}),
        // A rating whose reader later chose to leave their address off has none to show.
        ...(rating?.email && rating.caseNumber ? { rater: { email: rating.email, caseNumber: rating.caseNumber } } : {}),
        scrubbed: r.scrubbedAt !== undefined,
        ...(r.editText !== undefined && r.editAt !== undefined ? { edit: { text: r.editText, at: r.editAt } } : {}),
        createdAt: r.createdAt,
        ...(r.reviewedAt !== undefined ? { reviewedAt: r.reviewedAt } : {}),
        ...(r.source === "site" ? await samePerson(ctx, r) : {}),
      };
    };
    // A rating replaced by the same person's written review is shown on that review, not as a second entry.
    const waiting = [
      ...(
        await ctx.db
          .query("siteReviews")
          .withIndex("by_status_created", (q) => q.eq("status", "pending"))
          .take(ADMIN_READ)
      ).filter((r) => r.supersededBy === undefined),
      ...(await waitingEdits(ctx)),
    ];
    const decided = [
      ...(await ctx.db.query("siteReviews").withIndex("by_status_created", (q) => q.eq("status", "approved")).order("desc").take(ADMIN_READ)),
      ...(await ctx.db.query("siteReviews").withIndex("by_status_created", (q) => q.eq("status", "declined")).order("desc").take(ADMIN_READ)),
    ]
      .filter((r) => r.editText === undefined)
      .sort((a, b) => b.createdAt - a.createdAt);
    return {
      waiting: await Promise.all(waiting.map(shape)),
      decided: await Promise.all(decided.slice(0, ADMIN_READ).map(shape)),
    };
  },
});

/** Shown reviews whose new words wait to be read, oldest first. */
const waitingEdits = (ctx: QueryCtx) => ctx.db.query("siteReviews").withIndex("by_edit_at", (q) => q.gt("editAt", 0)).take(ADMIN_READ);

/** How close in time a rating and a written review with no address must be for the admin page to ask. */
export const SAME_PERSON_WINDOW_MS = 3 * 60 * 60 * 1000;

/** What the admin page says about a written review's rating: the one it replaced, or one that may be the same person's. */
async function samePerson(
  ctx: QueryCtx,
  r: Doc<"siteReviews">,
): Promise<{ replaces?: { rating: number; createdAt: number }; maybeSameAs?: { id: Id<"siteReviews">; rating: number; createdAt: number; minutes: number } }> {
  if (r.raterKey) {
    const mine = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", r.raterKey)).take(20);
    const replaced = mine.find((x) => x.supersededBy === r._id);
    return replaced ? { replaces: { rating: replaced.rating, createdAt: replaced.createdAt } } : {};
  }
  if (r.status !== "pending") return {};
  const near = await ctx.db
    .query("siteReviews")
    .withIndex("by_created", (q) => q.gte("createdAt", r.createdAt - SAME_PERSON_WINDOW_MS).lte("createdAt", r.createdAt + SAME_PERSON_WINDOW_MS))
    .take(200);
  const match = near
    .filter((x) => x.source === "alert" && x.rating === r.rating && x.status !== "declined" && x.supersededBy === undefined)
    .sort((a, b) => Math.abs(a.createdAt - r.createdAt) - Math.abs(b.createdAt - r.createdAt))[0];
  return match
    ? { maybeSameAs: { id: match._id, rating: match.rating, createdAt: match.createdAt, minutes: Math.round(Math.abs(match.createdAt - r.createdAt) / 60_000) } }
    : {};
}

/**
 * The owner says a written review and a rating are one person's (offered when the review came with no address):
 * the review takes the rating's place, as it would have had the sealed link come with it. SECURITY: requireAdmin.
 */
export const merge = mutation({
  args: { reviewId: v.id("siteReviews"), ratingReviewId: v.id("siteReviews") },
  returns: v.null(),
  handler: async (ctx, { reviewId, ratingReviewId }) => {
    await requireAdmin(ctx);
    const review = await ctx.db.get(reviewId);
    const rating = await ctx.db.get(ratingReviewId);
    if (!review || review.source !== "site") throw new Error("That written review no longer exists.");
    if (!rating || rating.source !== "alert") throw new Error("That rating no longer exists.");
    if (review.status === "declined") throw new Error("That review was declined, so it can't take the rating's place.");
    // The same key as the rating, so approving the review deletes the rating, as for any linked pair.
    if (rating.raterKey && review.raterKey !== rating.raterKey) await ctx.db.patch(review._id, { raterKey: rating.raterKey });
    if (review.status === "approved") await removeReview(ctx, rating._id);
    else if (rating.status === "pending") await ctx.db.patch(rating._id, { supersededBy: review._id });
    log.info("written review and rating joined by the owner", { review: review.status, rating: rating.status });
    return null;
  },
});

const CHANGED = "The reviewer changed the words just now. Read the new ones first.";

/** Show a shown review's new words in place of the old. `at` is the edit that was read. SECURITY: requireAdmin. */
export const approveEdit = mutation({
  args: { id: v.id("siteReviews"), at: v.number() },
  returns: v.null(),
  handler: async (ctx, { id, at }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.editText === undefined) throw new ConvexError("Those new words are no longer waiting.");
    if (row.editAt !== at) throw new ConvexError(CHANGED);
    await ctx.db.patch(id, { text: row.editText, editText: undefined, editAt: undefined, reviewedAt: Date.now() });
    log.info("review's new words approved", { rating: row.rating });
    await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
    return null;
  },
});

/**
 * Keep a shown review's approved words and drop the new ones, for one of the reasons 16 CFR 465.7(b) allows, never
 * for turning less kind. The reason is logged; the new words aren't kept. SECURITY: requireAdmin.
 */
export const declineEdit = mutation({
  args: { id: v.id("siteReviews"), at: v.number(), reason: v.union(v.literal("spam"), v.literal("abusive"), v.literal("personal"), v.literal("unrelated")) },
  returns: v.null(),
  handler: async (ctx, { id, at, reason }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.editText === undefined) throw new ConvexError("Those new words are no longer waiting.");
    if (row.editAt !== at) throw new ConvexError(CHANGED);
    await ctx.db.patch(id, { editText: undefined, editAt: undefined });
    log.info("review's new words declined", { rating: row.rating, reason });
    return null;
  },
});

/** Show a review on /reviews and the homepage. `text` is the words that were read. SECURITY: requireAdmin. */
export const approve = mutation({
  args: { id: v.id("siteReviews"), text: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That review no longer exists.");
    if (text !== undefined && text !== row.text) throw new ConvexError(CHANGED);
    if (row.scrubbedAt !== undefined) throw new Error("That review's words were deleted after it was declined, so it can't be shown.");
    await ctx.db.patch(id, { status: "approved", reviewedAt: Date.now(), declineReason: undefined, declineNote: undefined });
    if (!isShown(row) && isShown({ status: "approved", insider: row.insider })) await adjustTally(ctx, row.rating, 1);
    // One person counts once: a written review, once shown, takes the place of the same address's alert rating.
    const raterKey = row.raterKey;
    if (row.source === "site" && raterKey) {
      const ratings = await ctx.db.query("siteReviews").withIndex("by_rater_key", (q) => q.eq("raterKey", raterKey)).take(20);
      for (const r of ratings) if (r.source === "alert") await removeReview(ctx, r._id);
    }
    log.info("review approved", { rating: row.rating });
    await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
    return null;
  },
});

/**
 * Keep a review off the site, for one of the reasons 16 CFR 465.7(b) allows; never its stars. On a review already
 * declined it changes the reason and keeps the decision's date, which the 90-day scrub counts from.
 * SECURITY: requireAdmin.
 */
export const decline = mutation({
  args: { id: v.id("siteReviews"), reason: declineReason, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, reason, note }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(id);
    if (!row) throw new Error("That review no longer exists.");
    const words = note?.trim().slice(0, DECLINE_NOTE_MAX) || undefined;
    if (reason === "other" && !words) throw new ConvexError("Say why in a few words.");
    if (row.status === "declined") {
      await ctx.db.patch(id, { declineReason: reason, declineNote: words });
      log.info("decline reason changed", { reason });
      return null;
    }
    await ctx.db.patch(id, { status: "declined", reviewedAt: Date.now(), declineReason: reason, declineNote: words, editText: undefined, editAt: undefined });
    if (isShown(row)) await adjustTally(ctx, row.rating, -1);
    if (row.source === "site") await releaseRatings(ctx, row);
    log.info("review declined", { rating: row.rating, reason });
    await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
    return null;
  },
});

/**
 * Change a declined review's reason from the command line (`npx convex run siteReviews:relabelDeclined --prod`), for a
 * fix while the admin page that can do it waits for the night deploy. Changes nothing else.
 */
export const relabelDeclined = internalMutation({
  args: { id: v.id("siteReviews"), reason: declineReason, note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, reason, note }) => {
    const row = await ctx.db.get(id);
    if (!row || row.status !== "declined") throw new Error("Only a declined review's reason can be changed here.");
    const words = note?.trim().slice(0, DECLINE_NOTE_MAX) || undefined;
    if (reason === "other" && !words) throw new Error("Say why in a few words.");
    await ctx.db.patch(id, { declineReason: reason, declineNote: words });
    return null;
  },
});

/** Delete a review for good, and take it out of the count if it was shown. The one shared step of the two below. */
export async function removeReview(ctx: MutationCtx, id: Id<"siteReviews">): Promise<boolean> {
  const row = await ctx.db.get(id);
  if (!row) return false;
  await ctx.db.delete(id);
  if (row.source === "site") await releaseRatings(ctx, row);
  if (isShown(row)) await adjustTally(ctx, row.rating, -1);
  log.info("review deleted", { rating: row.rating, wasShown: isShown(row), source: row.source });
  if (isShown(row)) await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
  return true;
}

/**
 * Delete a review for good: the reviewer asked for it to be removed (the thanks screen says they can), or it was a
 * test. Declining keeps the rating and reason; this keeps nothing. SECURITY: requireAdmin.
 */
export const remove = mutation({
  args: { id: v.id("siteReviews") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    await requireAdmin(ctx);
    if (!(await removeReview(ctx, id))) throw new Error("That review no longer exists.");
    return null;
  },
});

/** The same, from the command line (`npx convex run siteReviews:removeById`), for cleaning up tests. */
export const removeById = internalMutation({
  args: { id: v.id("siteReviews") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => removeReview(ctx, id),
});

export const waitingCount = internalQuery({
  args: {},
  returns: v.array(v.object({ name: v.string(), rating: v.number(), text: v.string() })),
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("siteReviews")
      .withIndex("by_status_created", (q) => q.eq("status", "pending"))
      .take(ADMIN_READ);
    // A rating replaced by the same person's written review isn't a second thing to read.
    return [
      ...rows.filter((r) => r.supersededBy === undefined).map((r) => ({ name: r.name, rating: r.rating, text: r.text })),
      ...(await waitingEdits(ctx)).map((r) => ({ name: `${r.name} (new words)`, rating: r.rating, text: r.editText ?? "" })),
    ];
  },
});

/** One email to the owner: the reviews waiting right now, read at send time. Charges the once-a-day limit itself. */
export const notifyOwner = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const to = getSecurityAlertEmail();
    if (!to) {
      log.warn("no owner address configured; the waiting-reviews email wasn't sent", {});
      return null;
    }
    try {
      const waiting = await ctx.runQuery(internal.siteReviews.waitingCount, {});
      if (waiting.length === 0) return null;
      if (!(await ctx.runMutation(internal.siteReviews.chargeNotice, {}))) return null;
      const lines = waiting
        .slice(0, 20)
        .map((w) => `- ${w.name}, ${w.rating} of 5${w.text ? `: ${w.text.length > 160 ? `${w.text.slice(0, 157)}...` : w.text}` : " (no words)"}`);
      const text = [
        "These reviews wait for you before they show on the site:",
        "",
        ...lines,
        "",
        `Approve or decline on the admin page: ${SITE_URL}/admin#reviews`,
        "",
        "Decline only spam or fake reviews, abuse, someone's personal information, or a review of something else. Never decline a review for its stars.",
        "You get this at most once a day.",
      ].join("\n");
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = text
        .split("\n")
        .map((l) => (l ? `<p>${esc(l)}</p>` : ""))
        .join("");
      const result = await sendOwnerMail(ctx, "site-review", getResend(), {
        to,
        subject: `Reviews waiting for you: ${waiting.length}`,
        html,
        text,
      });
      if (result.error) await recordError(ctx, "action", "siteReviews.notifyOwner", new Error(`owner email failed: ${JSON.stringify(result.error)}`));
    } catch (error) {
      await recordError(ctx, "action", "siteReviews.notifyOwner", error);
    }
    return null;
  },
});

// ============================================================================
// Refreshing the pages
// ============================================================================

/** Waits before each retry of a refused refresh; after the last, the failure is recorded. */
const REFRESH_RETRY_MS = [MS_PER_MINUTE, 5 * MS_PER_MINUTE, 30 * MS_PER_MINUTE] as const;

/**
 * Refresh /reviews and the homepage now rather than at the end of their daily window. Needs REVALIDATE_SECRET on
 * the deployment; without it the change shows within a day, and a warning says so. A refused call is retried,
 * then recorded with `recordError`, which emails the owner.
 */
export const refreshPages = internalAction({
  args: { attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const key = process.env.REVALIDATE_SECRET;
    if (!key) {
      log.warn("REVALIDATE_SECRET isn't set; the reviews show the change when the pages next regenerate", {});
      return null;
    }
    let failure: string | null = null;
    try {
      const res = await fetch(`${SITE_URL}/api/revalidate-reviews`, {
        method: "POST",
        headers: { "x-revalidate-secret": key },
      });
      if (!res.ok) failure = `HTTP ${res.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (failure === null) return null;
    const attempt = args.attempt ?? 0;
    const wait = REFRESH_RETRY_MS[attempt];
    if (wait !== undefined) {
      log.warn("reviews refresh failed; trying again", { attempt, failure });
      await ctx.scheduler.runAfter(wait, internal.siteReviews.refreshPages, { attempt: attempt + 1 });
      return null;
    }
    await recordError(
      ctx,
      "action",
      "siteReviews.refreshPages",
      new Error(`/reviews and the homepage weren't refreshed after ${attempt + 1} tries (${failure}); they show the change within a day.`),
    );
    return null;
  },
});

// ============================================================================
// Retention
// ============================================================================

/**
 * Delete the words, name and address of reviews declined more than DECLINED_KEEP_MS ago (daily, crons.ts). The
 * rating, the reason and Senja's id stay, so the record of what was declined and why survives, and a Senja review
 * is never copied in again. Reschedules itself while a full batch remains.
 */
export const scrubDeclined = internalMutation({
  // `after`: the createdAt a stopped run reached. Declined rows are read oldest first and wiped rows stay
  // declined, so without it every run would look at the same first 1,000 and never reach the newer ones.
  args: { after: v.optional(v.number()) },
  returns: v.object({ scrubbed: v.number(), notes: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    const cutoff = now - DECLINED_KEEP_MS;
    let scrubbed = 0;
    let looked = 0;
    let more = false;
    let reached: number | undefined;
    for await (const r of ctx.db
      .query("siteReviews")
      .withIndex("by_status_created", (q) => q.eq("status", "declined").gte("createdAt", args.after ?? 0))) {
      looked += 1;
      if (looked > SCRUB_BATCH * 5) {
        more = true;
        break;
      }
      reached = r.createdAt;
      if (r.scrubbedAt !== undefined || r.reviewedAt === undefined || r.reviewedAt > cutoff) continue;
      await ctx.db.patch(r._id, { text: "", name: "", email: undefined, declineNote: undefined, scrubbedAt: now });
      scrubbed += 1;
      if (scrubbed >= SCRUB_BATCH) {
        more = true;
        break;
      }
    }
    if (scrubbed > 0) log.info("declined reviews' words deleted", { scrubbed });
    // Private notes go after NOTE_KEEP_MS whatever became of the review; the index reads only rows that have one.
    let notes = 0;
    for await (const r of ctx.db
      .query("siteReviews")
      .withIndex("by_note_at", (q) => q.gt("privateNoteAt", 0).lt("privateNoteAt", now - NOTE_KEEP_MS))) {
      await ctx.db.patch(r._id, { privateNote: undefined, privateNoteAt: undefined });
      notes += 1;
      if (notes >= SCRUB_BATCH) {
        more = true;
        break;
      }
    }
    if (notes > 0) log.info("private review notes deleted", { notes });
    // A full batch of either: one more run, scheduled once.
    if (more) await ctx.scheduler.runAfter(0, internal.siteReviews.scrubDeclined, reached !== undefined ? { after: reached } : {});
    return { scrubbed, notes };
  },
});

// ============================================================================
// Senja, for links already sent
// ============================================================================

const senjaReview = v.object({
  senjaId: v.string(),
  rating: v.number(),
  text: v.string(),
  name: v.string(),
  createdAt: v.number(),
});

/** Store the Senja reviews not copied before. `approve` is for the one-time first copy of reviews already shown. */
export const storeFromSenja = internalMutation({
  args: { reviews: v.array(senjaReview), approve: v.optional(v.boolean()) },
  returns: v.object({ added: v.number(), waiting: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let added = 0;
    let waiting = 0;
    for (const r of args.reviews) {
      const held = await ctx.db
        .query("siteReviews")
        .withIndex("by_senja_id", (q) => q.eq("senjaId", r.senjaId))
        .first();
      if (held) continue;
      const insider = INSIDER_REVIEW_IDS.has(r.senjaId);
      const shown = args.approve === true || insider;
      await ctx.db.insert("siteReviews", {
        rating: r.rating,
        text: r.text,
        name: r.name,
        status: shown ? "approved" : "pending",
        source: "senja",
        senjaId: r.senjaId,
        ...(insider ? { insider: true } : {}),
        createdAt: r.createdAt,
        ...(shown ? { reviewedAt: now } : {}),
      });
      if (shown && !insider) await adjustTally(ctx, r.rating, 1);
      added += 1;
      if (!shown) waiting += 1;
    }
    if (waiting > 0) await noteWaiting(ctx);
    if (args.approve === true && added > 0) await ctx.scheduler.runAfter(0, internal.siteReviews.refreshPages, {});
    return { added, waiting };
  },
});

/**
 * Copy what Senja's form has collected (daily, crons.ts). A script Senja can't serve or can't be read is recorded
 * and retried tomorrow; it never reads as "no reviews".
 */
export const importFromSenja = internalAction({
  args: { approve: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    try {
      const res = await fetch(SENJA_WIDGET_URL);
      if (!res.ok) throw new Error(`Senja answered ${res.status}`);
      const all = parseSenjaWidget(await res.text());
      if (!all) throw new Error("no review array in the Senja widget script");
      const reviews = all.map((r) => ({
        senjaId: r.id,
        rating: r.rating,
        text: r.text,
        name: r.name,
        createdAt: senjaTime(r.date),
      }));
      const { added, waiting } = await ctx.runMutation(internal.siteReviews.storeFromSenja, {
        reviews,
        ...(args.approve ? { approve: true } : {}),
      });
      log.info("Senja reviews copied", { read: reviews.length, added, waiting });
    } catch (error) {
      await recordError(ctx, "action", "siteReviews.importFromSenja", error);
    }
    return null;
  },
});
