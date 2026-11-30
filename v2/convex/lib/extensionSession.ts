/**
 * A Chrome extension session, by its token's SHA-256 (convex/extensionLink.ts makes them). Here so every module the
 * extension calls checks a session the same way.
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";

const HASH_RE = /^[0-9a-f]{64}$/;

/** The session behind a token's hash, or null for one that's unknown or whose account is being deleted. */
export async function liveSession(ctx: QueryCtx, tokenHash: string): Promise<Doc<"extensionSessions"> | null> {
  if (!HASH_RE.test(tokenHash)) return null;
  const row = await ctx.db
    .query("extensionSessions")
    .withIndex("by_hash", (q) => q.eq("tokenHash", tokenHash))
    .first();
  if (!row) return null;
  const user = await ctx.db.get(row.userId);
  if (!user || user.deletedAt) return null;
  return row;
}

/** In a mutation the clock can be read, so an expired token stops here too, not only at the site. */
export async function sessionNow(ctx: MutationCtx, tokenHash: string): Promise<Doc<"extensionSessions"> | null> {
  const row = await liveSession(ctx, tokenHash);
  return row && row.expiresAt > Date.now() ? row : null;
}
