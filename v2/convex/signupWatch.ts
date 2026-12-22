/**
 * Every hour: have new accounts stopped arriving, by email or through Google? One email when they do and one when they
 * come back (lib/signupQuiet.ts has the rule). It reads when accounts were made and by which way in, never whose.
 *
 * @module
 */
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { quietChange } from "./lib/signupQuiet";

/** The newest accounts read: 14 days at three times December 2026's pace, before and after a long silence. */
const NEWEST = 1000;

const WAYS = [
  { provider: "password", name: "by email", check: "Try a sign-up at https://permtracker.app/signup with an address you can read: the Cloudflare check, then the code." },
  { provider: "google", name: "through Google", check: "Try Continue with Google at https://permtracker.app/signup." },
] as const;

export const check = internalMutation({
  args: { now: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now();
    const accounts = await ctx.db.query("authAccounts").order("desc").take(NEWEST);
    for (const way of WAYS) {
      const made = accounts
        // An email account counts once its code was typed: an unfinished one is what a broken sign-up leaves behind.
        .filter((a) => a.provider === way.provider && (way.provider !== "password" || !!a.emailVerified))
        .map((a) => a._creationTime);
      const change = quietChange(made, now);
      if (!change) continue;
      await ctx.scheduler.runAfter(0, internal.notificationActions.sendAdminNotificationEmail, {
        subject: change.kind === "quiet" ? `Nobody has signed up ${way.name} for ${change.quiet.hours} hours` : `Sign-ups ${way.name} are back`,
        body:
          change.kind === "quiet"
            ? `The last new account ${way.name} was ${change.quiet.hours} hours ago. Before that there were about ${Math.round(change.quiet.perDay * 10) / 10} a day, so sign-up may be broken.\n\n${way.check}\n\nOne more email comes when someone gets through.`
            : `Someone signed up ${way.name}, the first in ${change.hours} hours.`,
        route: "notice.signup-quiet",
      });
    }
    return null;
  },
});
