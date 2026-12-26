/**
 * Sessions that ended, and an account the admin locked (isUserSuspended in suspension.ts): no way of signing in opens
 * it, and its open sessions end. Its API keys, webhooks and calendar addresses stop answering too, each where it's read, and work again
 * once the lock is lifted: nothing is deleted or changed.
 */
import { ConvexError } from "convex/values";
import type { UserIdentity } from "convex/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import { ACCOUNT_LOCKED_TEXT, isUserSuspended } from "./suspension";

export async function lockedByAdmin(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<boolean> {
  const profile = await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .first();
  return isUserSuspended(profile);
}

/** Every sign-in passes here before its session is made (beforeSessionCreation in convex/auth.ts). */
export async function refuseLockedAccount(ctx: Pick<QueryCtx, "db">, userId: Id<"users">): Promise<void> {
  if (await lockedByAdmin(ctx, userId)) throw new ConvexError(ACCOUNT_LOCKED_TEXT);
}

/**
 * Whether a token outlived its session. A token stays good for up to an hour after its session is deleted, by a
 * sign-out, a password reset, a change of email or the admin's lock, so every call looks its session up. A page still
 * open on that session goes to sign-in (src/components/session/SessionKeeper.tsx).
 */
export async function sessionEnded(ctx: Pick<QueryCtx, "db">, subject: string): Promise<boolean> {
  const [, sessionId] = subject.split("|");
  const session = sessionId ? ctx.db.normalizeId("authSessions", sessionId) : null;
  return session !== null && (await ctx.db.get(session)) === null;
}

/** An action's signed-in identity, or null when nobody is signed in or the session has ended. */
export async function openIdentity(ctx: Pick<ActionCtx, "auth" | "runQuery">): Promise<UserIdentity | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const ended: boolean = await ctx.runQuery(internal.accountLock.ended, { subject: identity.subject });
  return ended ? null : identity;
}

/**
 * Ends every open session, the site's and the Chrome extension's, but `keep` and any begun after `madeBefore`. The
 * refresh tokens go in batches behind it.
 */
export async function endSessions(
  ctx: MutationCtx,
  userId: Id<"users">,
  keep?: Id<"authSessions"> | null,
  madeBefore = Infinity,
): Promise<void> {
  const sessions = await ctx.db
    .query("authSessions")
    .withIndex("userId", (q) => q.eq("userId", userId))
    .collect();
  for (const session of sessions) {
    if (session._id === keep || session._creationTime > madeBefore) continue;
    await ctx.db.delete(session._id);
    await ctx.scheduler.runAfter(0, internal.accountLock.clearTokens, { sessionId: session._id });
  }
  const extension = await ctx.db
    .query("extensionSessions")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const row of extension) if (row._creationTime <= madeBefore) await ctx.db.delete(row._id);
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
