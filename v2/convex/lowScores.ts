/**
 * A low score reaches the owner the same day it's given, each one on its own: the review form's, a tap in an email or
 * the app, a Telegram button, and the private note that can follow. The once-a-day "reviews waiting" email named the
 * first and left the rest for whoever opened the admin page.
 *
 * Each waits NOTICE_DELAY_MS, past the minute in which a mail scanner opens every box of an email and its burst is
 * taken back, then reads the row again: a review withdrawn, declined or raised above LOW_SCORE says nothing. The same
 * score and note on one row is one email, however many taps or retries scheduled it.
 */

import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { getSecurityAlertEmail } from "./lib/admin";
import { getResend } from "./lib/email";
import { recordError } from "./lib/errorRecording";
import { SITE_URL } from "./lib/links";
import { sendOwnerMail } from "./lib/ownerMail";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { MS_PER_DAY, MS_PER_MINUTE } from "./lib/time";

/** A score of this many stars or fewer is told at once. */
export const LOW_SCORE = 3;
export const LOW_SCORE_DELAY_MS = 5 * MS_PER_MINUTE;
/** At most this many a day; past it they wait on the admin page, where every one is listed. */
export const LOW_SCORE_LIMIT = { limit: 20, windowMs: MS_PER_DAY };

const target = v.union(v.object({ review: v.id("siteReviews") }), v.object({ rating: v.id("alertRatings") }));
type Target = { review: Id<"siteReviews"> } | { rating: Id<"alertRatings"> };

/** Schedule the owner's email for a score, when it's a low one. */
export async function tellLowScore(ctx: MutationCtx, score: number, about: Target): Promise<void> {
  if (score > LOW_SCORE) return;
  await ctx.scheduler.runAfter(LOW_SCORE_DELAY_MS, internal.lowScores.notify, { about });
}

/** What the email says, or null when there's nothing left to tell or it has been told. Charges the day's budget. */
export const claim = internalMutation({
  args: { about: target },
  returns: v.union(v.null(), v.object({ score: v.number(), where: v.string(), words: v.string(), note: v.string() })),
  handler: async (ctx, { about }) => {
    let told: { score: number; where: string; words: string; note: string } | null = null;
    if ("review" in about) {
      const r = await ctx.db.get(about.review);
      if (r && r.status !== "declined" && r.rating <= LOW_SCORE) {
        told = { score: r.rating, where: r.source === "site" ? "the review form" : `a rating box (${r.via ?? "alert-email"})`, words: r.text, note: r.privateNote ?? "" };
      }
    } else {
      const r = await ctx.db.get(about.rating);
      if (r && r.score !== undefined && r.score <= LOW_SCORE) told = { score: r.score, where: `a ${r.channel ?? "email"} alert about a ${r.kind ?? "case"}`, words: "", note: r.note ?? "" };
    }
    if (!told) return null;
    const id = "review" in about ? about.review : about.rating;
    const once = await checkAndRecordRateLimit(ctx, `${id}|${told.score}|${told.note.length}`, "low_score_once", { limit: 1, windowMs: MS_PER_DAY });
    if (!once.allowed) return null;
    return (await checkAndRecordRateLimit(ctx, "admin", "low_score_notice", LOW_SCORE_LIMIT)).allowed ? told : null;
  },
});

export const notify = internalAction({
  args: { about: target },
  returns: v.union(v.literal("sent"), v.literal("nothing"), v.literal("failed")),
  handler: async (ctx, { about }): Promise<"sent" | "nothing" | "failed"> => {
    const to = getSecurityAlertEmail();
    if (!to) return "nothing";
    try {
      const told = await ctx.runMutation(internal.lowScores.claim, { about });
      if (!told) return "nothing";
      const stars = `${told.score} ${told.score === 1 ? "star" : "stars"}`;
      const text = [
        `${stars}, from ${told.where}.`,
        ...(told.words ? ["", "Their review:", told.words] : []),
        ...(told.note ? ["", "Their private note:", told.note] : []),
        "",
        `Every rating and note: ${SITE_URL}/admin#reviews`,
      ].join("\n");
      const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const html = text.split("\n").map((l) => (l ? `<p>${esc(l)}</p>` : "")).join("");
      const result = await sendOwnerMail(ctx, "low-score", getResend(), { to, subject: `A ${told.score}-star rating${told.note ? ", with a private note" : ""}`, html, text });
      if (result.error) {
        await recordError(ctx, "action", "lowScores.notify", new Error(`owner email failed: ${JSON.stringify(result.error)}`));
        return "failed";
      }
      return "sent";
    } catch (error) {
      await recordError(ctx, "action", "lowScores.notify", error);
      return "failed";
    }
  },
});
