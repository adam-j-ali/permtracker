/** An ended session and the admin's lock on an account, where actions and the site's server ask about it (convex/lib/accountLock.ts). */
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { endSessions, lockedByAdmin, sessionEnded, signedInNow } from "./lib/accountLock";
import { hashApiKey } from "./lib/apiKeyFormat";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { getAuthSessionId } from "./lib/authUserId";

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

/** Ends them all and keeps the one it was pressed on. */
export const signOutElsewhere = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const userId = await signedInNow(ctx);
    if (!userId) throw new ConvexError("Sign in to sign out your other devices.");
    await endSessions(ctx, userId, await getAuthSessionId(ctx));
    return null;
  },
});

/**
 * What a new password leaves on, asked by the reset page once it's changed: someone who was in the account could have
 * made any of these, and they answer to no session. The ones that have already stopped aren't named.
 */
export const stillOn = query({
  args: {},
  returns: v.union(v.array(v.union(v.literal("keys"), v.literal("webhooks"), v.literal("calendars"), v.literal("chat"))), v.null()),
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
    const live = keys.some((k) => k.revokedAt === undefined && (k.expiresAt ?? Infinity) > now && (k.graceUntil ?? Infinity) > now);
    return [
      ...(live ? (["keys"] as const) : []),
      ...(webhook ? (["webhooks"] as const) : []),
      ...(calendar ? (["calendars"] as const) : []),
      ...(chat?.chatId !== undefined ? (["chat"] as const) : []),
    ];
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
