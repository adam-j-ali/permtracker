/**
 * Welcome Email Actions
 *
 * Sends the welcome email to a new user after sign-up.
 *
 * INTERNAL ACTIONS:
 * - sendWelcomeEmail: Send welcome email to a single user
 *
 * @module
 */

import { internalAction, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { sideOf, type Side } from "./lib/audience";
import { reviewLinkFor } from "./siteReviews";
import { v } from "convex/values";
import { getResend, FROM_EMAIL, sendOrQueue } from "./lib/email";
import { htmlAndText } from "./lib/emailRender";
import { WelcomeEmail } from "../src/emails/WelcomeEmail";
import { createLogger } from "./lib/logging";
import { recordError } from "./lib/errorRecording";

const log = createLogger("WelcomeEmail");

const WELCOME_SUBJECT = "Welcome to PERM Tracker: your account is ready";

/** Shared logic for rendering and sending the welcome email. */
async function renderAndSend(
  ctx: ActionCtx,
  to: string,
  userName: string,
  label: string,
  side: Side = "managing",
): Promise<void> {
  const reviewUrl = await reviewLinkFor(to, undefined, "welcome-email");
  const { html, text } = await htmlAndText(WelcomeEmail({ userName, side, reviewUrl }));
  const resend = getResend();

  const { error } = await sendOrQueue(ctx, "welcome", resend, {
    from: FROM_EMAIL,
    to: [to],
    subject: WELCOME_SUBJECT,
    html,
    text,
  });

  if (error) {
    log.error(`Failed to send ${label}`, { error: error.message });
    await recordError(ctx, "action", `welcomeEmail.${label}`, new Error(error.message), { extra: `to: ${to}` });
    throw new Error(`${label} failed: ${error.message}`);
  }

  log.info(`${label} sent`);
}

/**
 * Send a welcome email to a single user.
 * Called after signup (post-verification / OAuth completion).
 */
export const sendWelcomeEmail = internalAction({
  args: {
    to: v.string(),
    userName: v.string(),
    /** The new account, so the email speaks to the side it picked (read when it sends, after setup saved it). */
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    const side = args.userId ? await ctx.runQuery(internal.welcomeEmail.sideOfUser, { userId: args.userId }) : "managing";
    if (side === null) {
      log.info("welcome email not sent: the account was deleted or suspended after it was scheduled");
      return;
    }
    await renderAndSend(ctx, args.to, args.userName, "welcome email", side);
  },
});


/**
 * Which side an account is on, from the role its setup saved (convex/lib/audience.ts). Null when the account is gone,
 * being deleted or suspended, so it gets no welcome.
 */
export const sideOfUser = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.literal("waiting"), v.literal("managing"), v.null()),
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user || user.deletedAt !== undefined) return null;
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    if (!profile || profile.deletedAt !== undefined || profile.suspendedAt !== undefined) return null;
    return sideOf(profile);
  },
});
