/**
 * An account the admin locked by hand (isLockedByAdmin in suspension.ts): no way of signing in opens it, and its open
 * sessions end. Its API keys, webhooks and calendar addresses stop answering too, each where it's read, and work again
 * once the lock is lifted: nothing is deleted or changed. The hour's lock after wrong passwords is another thing: Google still opens that account, and its
 * sessions stay.
 */
import { ConvexError } from "convex/values";
import type { UserIdentity } from "convex/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import { ACCOUNT_LOCKED_TEXT, isLockedByAdmin } from "./suspension";

export async function lockedByAdmin(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<boolean> {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .first();
  return isLockedByAdmin(profile);
}

/** Every sign-in passes here before its session is made (beforeSessionCreation in convex/auth.ts). */
export async function refuseLockedAccount(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<void> {
  if (await lockedByAdmin(ctx, userId)) throw new ConvexError(ACCOUNT_LOCKED_TEXT);
}

/**
 * Whether a token outlived its session because the account was locked. A token stays good for up to an hour after its
 * session is deleted, so a missing session is looked at again; one that ended any other way answers as it always has.
 */
export async function endedByLock(ctx: Pick<QueryCtx, "db">, subject: string): Promise<boolean> {
  const [userId, sessionId] = subject.split("|");
  if (!sessionId) return false;
  const session = ctx.db.normalizeId("authSessions", sessionId);
  if (session && (await ctx.db.get(session))) return false;
  const user = ctx.db.normalizeId("users", userId ?? "");
  return user !== null && (await lockedByAdmin(ctx, user));
}

/** An action's signed-in identity, or null when nobody is signed in or the admin locked the account. */
export async function openIdentity(ctx: Pick<ActionCtx, "auth" | "runQuery">): Promise<UserIdentity | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const ended: boolean = await ctx.runQuery(internal.accountLock.ended, { subject: identity.subject });
  return ended ? null : identity;
}

/**
 * Ends every open session, the site's and the Chrome extension's, but `keep`. The refresh tokens go in batches behind it.
 */
export async function endSessions(ctx: MutationCtx, userId: Id<"users">, keep?: Id<"authSessions"> | null): Promise<void> {
  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .collect();
  for (const session of sessions) {
    if (session._id === keep) continue;
    await ctx.db.delete(session._id);
    await ctx.scheduler.runAfter(0, internal.accountLock.clearTokens, { sessionId: session._id });
  }
  const extension = await ctx.db
    .query("extensionSessions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of extension) await ctx.db.delete(row._id);
}

/** Tells the site to ask about the account's API keys again now, not when its minute's copy runs out. */
export async function recheckKeys(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const keys = await ctx.db
    .query("apiKeys")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  const keyIds = keys.filter((k) => k.revokedAt === undefined).map((k) => k.keyId);
  if (keyIds.length > 0) await ctx.scheduler.runAfter(0, internal.apiKeys.pushRevoke, { keyIds });
}
