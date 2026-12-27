/**
 * A warning to the admin when one address is refused sign-in again and again. It changes nothing on the account: the
 * limits slow the guessing (20 sign-ins for an address in 15 minutes at the site, convex/lib/rateLimit.ts, and 10 wrong
 * passwords an hour for an account in Convex Auth), and a lock could be set off by anyone who knows the address.
 *
 * It's sent on the 10th refusal within 30 minutes, when an IP address was refused for flooding in the same half hour,
 * and once an hour at most for one address.
 */

import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { getUserByEmail } from "./lib/auth";
import { MS_PER_HOUR, MS_PER_MINUTE } from "./lib/time";

const FAIL_WINDOW_MS = 30 * MS_PER_MINUTE;
const FAIL_THRESHOLD = 10;
const WARN_AGAIN_MS = MS_PER_HOUR;

/** Counts one refusal by the per-email limit (convex/authRateLimit.ts), and warns the admin when they pile up. */
export const recordAuthFailure = internalMutation({
  args: {
    email: v.string(),
    action: v.string(), // e.g. "login", "password_reset"
  },
  handler: async (ctx, { email, action }) => {
    const normalizedEmail = email.toLowerCase().trim();
    if (!normalizedEmail) return { warned: false };

    const now = Date.now();
    const windowStart = now - FAIL_WINDOW_MS;
    const rowsSince = (key: string, since: number) =>
      ctx.db.query("rateLimits").withIndex("by_key_and_timestamp", (q) => q.eq("key", key).gte("timestamp", since));

    const key = `auth_fail:${normalizedEmail}`;
    await ctx.db.insert("rateLimits", { key, timestamp: now, identifier: normalizedEmail, action: `auth_fail:${action}` });

    const recent = await rowsSince(key, windowStart).collect();
    if (recent.length < FAIL_THRESHOLD) return { warned: false };

    const recentIpStrike = await ctx.db
      .query("rateLimits")
      .withIndex("by_timestamp", (q) => q.gte("timestamp", windowStart))
      .filter((q) => q.eq(q.field("action"), "ip_strike"))
      .first();
    if (!recentIpStrike) return { warned: false };

    if (!(await getUserByEmail(ctx, normalizedEmail))) return { warned: false };

    const warnedKey = `auth_warned:${normalizedEmail}`;
    if (await rowsSince(warnedKey, now - WARN_AGAIN_MS).first()) return { warned: false };
    await ctx.db.insert("rateLimits", { key: warnedKey, timestamp: now, identifier: normalizedEmail, action: "auth_warned" });

    await ctx.scheduler.runAfter(0, internal.notificationActions.sendAdminNotificationEmail, {
      subject: `[Security] Repeated failed sign-ins: ${normalizedEmail}`,
      body:
        `Someone keeps failing to sign in to this account.\n\n` +
        `Email: ${normalizedEmail}\n` +
        `Refused attempts in the last 30 minutes: ${recent.length}\n\n` +
        `The account isn't locked, and the sign-in limits are slowing the attempts. To lock it, use /admin/security.`,
      route: "notice.failed-signins",
    });
    return { warned: true };
  },
});

/**
 * Earlier releases of the sign-in page ask this about any address, before a password is sent. It tells nobody anything
 * now: the server says an account is locked once its password is right (convex/auth.ts). It stays for the tabs still
 * open on those releases.
 */
export const checkEmailSuspension = query({
  args: { email: v.string() },
  handler: async () => ({ suspended: false as const, reason: null }),
});
