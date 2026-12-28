/** An ended session and the admin's lock on an account, where actions and the site's server ask about it (convex/lib/accountLock.ts). */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { endSessions, lockedByAdmin, sessionEnded, signedInNow } from "./lib/accountLock";
import { hashApiKey } from "./lib/apiKeyFormat";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { getAuthSessionId } from "./lib/authUserId";
import { caseTitle } from "./lib/caseLabel";
import { stopPush } from "./lib/pushAddress";
import { teamOf } from "./lib/teamStore";

export const ended = internalQuery({
  args: { subject: v.string() },
  returns: v.boolean(),
  handler: (ctx, args) => sessionEnded(ctx, args.subject),
});

const TOKENS_A_BATCH = 500;

export const clearTokens = internalMutation({
  args: { sessionId: v.id("authSessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const tokens = await ctx.db
      .query("authRefreshTokens")
      .withIndex("sessionId", (q) => q.eq("sessionId", args.sessionId))
      .take(TOKENS_A_BATCH);
    for (const token of tokens) await ctx.db.delete(token._id);
    if (tokens.length === TOKENS_A_BATCH) await ctx.scheduler.runAfter(0, internal.accountLock.clearTokens, args);
    return null;
  },
});

/** For "Sign out my other devices" in Settings: whether the account has a session besides this one, or the extension's. */
export const elsewhere = query({
  args: {},
  returns: v.union(v.object({ devices: v.boolean(), extension: v.boolean() }), v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const here = await getAuthSessionId(ctx);
    const sessions = await ctx.db
      .query("authSessions")
      .withIndex("userId", (q) => q.eq("userId", userId))
      .take(2);
    const extension = await ctx.db
      .query("extensionSessions")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    return { devices: sessions.some((s) => s._id !== here), extension: extension !== null };
  },
});

/**
 * Ends them all and keeps the one it was pressed on. The account's notifications stop too, unless they come to this
 * browser: `here` is its own push address, null when it has none. A page opened before this was asked sends nothing, and
 * they're left as they are. Answers whether they were stopped.
 */
export const signOutElsewhere = mutation({
  args: { here: v.optional(v.union(v.string(), v.null())) },
  returns: v.boolean(),
  handler: async (ctx, { here }) => {
    const userId = await signedInNow(ctx);
    if (!userId) throw new ConvexError("Sign in to sign out your other devices.");
    await endSessions(ctx, userId, await getAuthSessionId(ctx));
    return here !== undefined && (await stopPush(ctx, userId, (address) => address !== here));
  },
});

/** How many of the cases someone else can still see are named: the newest, since one added by someone else is recent. */
const SHARED_NAMED = 5;
/** Shares read of each kind, newest first: past it the count says "more". */
const SHARES_READ = 200;

/** The account's cases someone else sees or hears about, newest first: a client's or a person's link, a client's recruitment page, a second person's reminders. */
async function sharedCases(ctx: QueryCtx, userId: Id<"users">): Promise<{ caseId: Id<"cases">; at: number }[]> {
  const links = await ctx.db
    .query("clientCaseLinks")
    .withIndex("by_ownerId", (q) => q.eq("ownerId", userId))
    .order("desc")
    .take(SHARES_READ);
  const pages = await ctx.db
    .query("recruitmentShares")
    .withIndex("by_userId", (q) => q.eq("userId", userId))
    .order("desc")
    .take(SHARES_READ);
  const reminded = await Promise.all(
    (["waiting", "confirmed"] as const).map((status) =>
      ctx.db
        .query("reminderRecipients")
        .withIndex("by_userId_and_status", (q) => q.eq("userId", userId).eq("status", status))
        .order("desc")
        .take(SHARES_READ),
    ),
  );
  const newest = new Map<Id<"cases">, number>();
  const seen = (caseId: Id<"cases">, at: number) => newest.set(caseId, Math.max(at, newest.get(caseId) ?? 0));
  for (const l of links) if (l.status !== "ended") seen(l.caseId, l.invitedAt);
  for (const p of pages) if (p.turnedOffAt === undefined) seen(p.caseId, p.createdAt);
  for (const r of reminded.flat()) seen(r.caseId, r.invitedAt);
  return [...newest].map(([caseId, at]) => ({ caseId, at })).sort((a, b) => b.at - a.at);
}

/**
 * What a new password leaves on, asked by the reset page once it's changed: someone who was in the account could have
 * made any of these, and they answer to no session. The ones that have already stopped aren't named.
 */
export const stillOn = query({
  args: {},
  returns: v.union(
    v.object({
      on: v.array(
        v.union(v.literal("keys"), v.literal("webhooks"), v.literal("calendars"), v.literal("googleCalendar"), v.literal("chat"), v.literal("push"), v.literal("team")),
      ),
      shared: v.array(v.object({ caseId: v.id("cases"), title: v.string() })),
      moreShared: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (!userId) return null;
    const now = Date.now();
    const keys = await ctx.db
      .query("apiKeys")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const api = await ctx.db
      .query("apiAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const webhook =
      api &&
      (await ctx.db
        .query("webhookEndpoints")
        .withIndex("by_account", (q) => q.eq("account", api.account))
        .first());
    const calendar = await ctx.db
      .query("calendarFeeds")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const chat = await ctx.db
      .query("telegramAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .first();
    const profile = await ctx.db
      .query("userProfiles")
      .withIndex("by_user_id", (q) => q.eq("userId", userId))
      .first();
    // A colleague invited while the switch was on still counts with it off: it comes back with the switch.
    const team = (await teamOf(ctx, userId)).some((r) => r.state !== "ended");
    const live = keys.some((k) => k.revokedAt === undefined && (k.expiresAt ?? Infinity) > now && (k.graceUntil ?? Infinity) > now);
    const shares = await sharedCases(ctx, userId);
    const shared = [];
    for (const { caseId } of shares.slice(0, SHARED_NAMED)) {
      const c = await ctx.db.get(caseId);
      if (c) shared.push({ caseId, title: caseTitle(c) });
    }
    return {
      on: [
        ...(live ? (["keys"] as const) : []),
        ...(webhook ? (["webhooks"] as const) : []),
        ...(calendar ? (["calendars"] as const) : []),
        ...(profile?.googleCalendarConnected ? (["googleCalendar"] as const) : []),
        ...(chat?.chatId !== undefined ? (["chat"] as const) : []),
        ...(profile?.pushSubscription ? (["push"] as const) : []),
        ...(team ? (["team"] as const) : []),
      ],
      shared,
      moreShared: Math.max(0, shares.length - SHARED_NAMED),
    };
  },
});

/**
 * Whether a Google sign-in was refused because the account is locked, asked by the site's server once the exchange has
 * failed (src/lib/auth/lockedGoogle.ts): Convex Auth says only that it failed. It answers for the code Google's answer
 * was just given and the browser that asked for it, both of which only that browser holds, so nobody can ask about
 * someone else's account.
 */
export const googleSignInLocked = query({
  args: { code: v.string(), verifier: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    if (!/^\d{8}$/.test(args.code) || !args.verifier) return false;
    // The library files a code as the hex SHA-256 of itself, as an API key is filed.
    const hash = await hashApiKey(args.code);
    const row = await ctx.db
      .query("authVerificationCodes")
      .withIndex("code", (q) => q.eq("code", hash))
      .first();
    if (!row || row.provider !== "google" || row.verifier !== args.verifier) return false;
    const account = await ctx.db.get(row.accountId);
    return account !== null && (await lockedByAdmin(ctx, account.userId));
  },
});
