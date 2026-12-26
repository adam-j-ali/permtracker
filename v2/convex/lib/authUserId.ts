import type { Auth } from "convex/server";
import type { Id } from "../_generated/dataModel";

/**
 * The signed-in account's id, or null: the sign-in library's own getAuthUserId, kept here because importing it from the
 * library loads all of it (270 KB) into every function's start-up. The id is the part of the token's subject before
 * the "|"; the session's is after it. authUserId.test.ts holds the two to the same answer.
 */
export async function getAuthUserId(ctx: { auth: Auth }): Promise<Id<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  const [userId] = identity.subject.split("|");
  return userId as Id<"users">;
}

/** The session the request came in, or null: the library's own getAuthSessionId, kept here for the same reason. */
export async function getAuthSessionId(ctx: { auth: Auth }): Promise<Id<"authSessions"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  const [, sessionId] = identity?.subject.split("|") ?? [];
  return sessionId ? (sessionId as Id<"authSessions">) : null;
}
