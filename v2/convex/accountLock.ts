/** An ended session and the admin's lock on an account, where actions and the site's server ask about it (convex/lib/accountLock.ts). */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, query } from "./_generated/server";
import { sessionEnded, lockedByAdmin } from "./lib/accountLock";
import { hashApiKey } from "./lib/apiKeyFormat";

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
