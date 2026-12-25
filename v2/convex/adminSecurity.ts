/**
 * Admin-only queries/mutations powering /admin/security.
 *
 * All functions require admin via requireAdmin() / getAdminProfile().
 * Read-only queries for dashboard views + mutations for manual override.
 */

import { v } from "convex/values";
import { query, mutation, type QueryCtx } from "./_generated/server";
import { getAdminEmail, requireAdmin } from "./lib/admin";
import { endSessions, recheckKeys } from "./lib/accountLock";
import { AUTO_REASON, getUserSuspension, setSuspension, clearSuspension } from "./lib/suspension";
import { MS_PER_DAY, MS_PER_HOUR } from "./lib/time";

/**
 * Aggregate summary numbers for the dashboard's top-of-page KPI cards.
 * Single round-trip — computed in one query to avoid multiple waterfalls.
 */
/** Rows each security panel read takes; the panel is admin-only, so it reads then filters. */
const SECURITY_READ = 500;
/** Rate-limit rows read for the last day's strike count. */
const STRIKES_READ = 4000;

/** Profiles holding a suspension, the newest first, by its own index: the accounts read never depend on how many exist. */
async function everSuspended(ctx: QueryCtx) {
  return await ctx.db
    .query("userProfiles")
    .withIndex("by_suspended_at", (q) => q.gt("suspendedAt", 0))
    .order("desc")
    .take(SECURITY_READ);
}

export const getSecuritySummary = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const now = Date.now();
    const dayAgo = now - MS_PER_DAY;

    // Active blocklist entries (expiresAt > now). Read up to 500 then filter
    // — this dashboard is admin-only so consistency over throughput.
    const allBlocks = await ctx.db.query("abuseBlocklist").take(SECURITY_READ);
    const activeBlocks = allBlocks.filter((b) => b.expiresAt > now);

    // Rate-limit rejections in last 24h — we keyed strikes under
    // "ip_strike:<ip>" so filter for that action prefix.
    const recentStrikes = await ctx.db
      .query("rateLimits")
      .withIndex("by_timestamp", (q) => q.gte("timestamp", dayAgo))
      .take(STRIKES_READ);
    const strikeHits = recentStrikes.filter((r) => r.action === "ip_strike").length;

    // System errors that might indicate abuse cascade
    const recentErrors = await ctx.db
      .query("systemErrors")
      .withIndex("by_created_at", (q) => q.gte("createdAt", dayAgo))
      .take(SECURITY_READ);

    // Flagged users (currently-active suspension)
    const flaggedCount = (await everSuspended(ctx)).filter((p) => getUserSuspension(p)).length;

    return {
      activeBlockedIps: activeBlocks.length,
      strikeHitsLast24h: strikeHits,
      systemErrorsLast24h: recentErrors.length,
      flaggedUsers: flaggedCount,
      generatedAt: now,
    };
  },
});

/**
 * Recent security events — unions strikes + systemErrors, newest first.
 * Client-side filtering by category keeps the query simple.
 */
export const listRecentEvents = query({
  args: {
    limit: v.optional(v.number()),
    sinceMs: v.optional(v.number()), // e.g., 24 * 60 * 60 * 1000 = last 24h
  },
  handler: async (ctx, { limit = 200, sinceMs = 72 * MS_PER_HOUR }) => {
    await requireAdmin(ctx);
    const cap = Math.min(Math.max(limit, 1), 500);
    const cutoff = Date.now() - sinceMs;

    // Rate-limit strikes
    const strikes = await ctx.db
      .query("rateLimits")
      .withIndex("by_timestamp", (q) => q.gte("timestamp", cutoff))
      .order("desc")
      .take(cap);

    // System errors
    const errors = await ctx.db
      .query("systemErrors")
      .withIndex("by_created_at", (q) => q.gte("createdAt", cutoff))
      .order("desc")
      .take(cap);

    // Normalize into a discriminated event union — each variant declares the
    // fields it actually carries instead of pretending all variants have all
    // of `ip`/`actor`/`endpoint`. Consumers can `switch` on `kind` exhaustively.
    type StrikeEvent = {
      kind: "strike";
      id: string;
      at: number;
      ip: string;
      endpoint: string;
      reason: string;
      severity: "warning";
    };
    type RateLimitEvent = {
      kind: "rate_limit";
      id: string;
      at: number;
      actor: string;
      endpoint: string;
      reason: string;
      severity: "info";
    };
    type ErrorEvent = {
      kind: "error";
      id: string;
      at: number;
      endpoint: string;
      reason: string;
      severity: "error";
    };
    type Event = StrikeEvent | RateLimitEvent | ErrorEvent;

    const events: Event[] = [];

    for (const s of strikes) {
      if (s.action === "ip_strike") {
        events.push({
          kind: "strike",
          id: `rl_${s._id}`,
          at: s.timestamp,
          ip: s.identifier,
          endpoint: s.action,
          reason: s.key,
          severity: "warning",
        });
      } else {
        events.push({
          kind: "rate_limit",
          id: `rl_${s._id}`,
          at: s.timestamp,
          actor: s.identifier,
          endpoint: s.action,
          reason: s.key,
          severity: "info",
        });
      }
    }

    for (const e of errors) {
      events.push({
        kind: "error",
        id: `se_${e._id}`,
        at: e.createdAt,
        endpoint: e.operation,
        reason: e.message,
        severity: "error",
      });
    }

    events.sort((a, b) => b.at - a.at);
    return events.slice(0, cap);
  },
});

/**
 * Users flagged for unusual activity. Returns minimal profile + suspension context.
 */
export const listFlaggedUsers = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const flagged = (await everSuspended(ctx))
      .map((p) => ({ profile: p, suspension: getUserSuspension(p) }))
      .filter((x): x is { profile: typeof x.profile; suspension: NonNullable<typeof x.suspension> } => x.suspension !== null);
    // Hydrate with user email
    const enriched = await Promise.all(
      flagged.map(async ({ profile, suspension }) => {
        const user = await ctx.db.get(profile.userId);
        return {
          profileId: profile._id,
          userId: profile.userId,
          email: user?.email ?? null,
          suspendedAt: suspension.at,
          suspendedUntil: suspension.until,
          suspendedReason: suspension.reason,
        };
      }),
    );
    enriched.sort((a, b) => b.suspendedAt - a.suspendedAt);
    return enriched;
  },
});

/** Admin: clear a user suspension. */
export const adminUnsuspendUser = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    await requireAdmin(ctx);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .unique();
    if (!profile) throw new Error("User profile not found");
    await ctx.db.patch(profile._id, clearSuspension());
    return { ok: true };
  },
});

/**
 * Admin: suspend the account an email address belongs to, for the days given or until lifted. The security page's
 * form, for an account the automatic checks never flagged. The address is matched trimmed and lower-cased, as accounts
 * store it; an address with no account says so and suspends nobody. Its open sessions end, its API keys, webhooks
 * and calendar addresses stop, and no way of signing in opens it until it's lifted (convex/lib/accountLock.ts).
 */
export const adminSuspendByEmail = mutation({
  args: { email: v.string(), reason: v.string(), days: v.optional(v.number()) },
  handler: async (ctx, { email, reason, days }) => {
    await requireAdmin(ctx);
    const address = email.trim().toLowerCase();
    // It would end this session and leave nobody to lift it.
    if (address === getAdminEmail()?.toLowerCase()) throw new Error("That's the admin's own account");
    const user = address.length <= 320 ? await ctx.db.query("users").withIndex("email", (q) => q.eq("email", address)).first() : null;
    if (!user) throw new Error(`No account uses ${address || "that address"}`);
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", user._id))
      .unique();
    if (!profile) throw new Error("That account has no profile to suspend");
    const now = Date.now();
    // "auto:" marks the lock after wrong passwords, which Google still opens (convex/lib/suspension.ts).
    const said = reason.trim().slice(0, 200) || "Suspended by the admin";
    const why = said.startsWith(AUTO_REASON.trim()) ? `By hand: ${said}` : said;
    await ctx.db.patch(
      profile._id,
      setSuspension({ atMs: now, reason: why, untilMs: days && days > 0 ? now + days * MS_PER_DAY : undefined }),
    );
    await endSessions(ctx, user._id);
    await recheckKeys(ctx, user._id);
    return { ok: true };
  },
});
