/**
 * Database-side rules for a firm's team, shared by convex/team.ts and account deletion (./deletion.ts): how a
 * colleague's place ends.
 *
 * @module
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { ENDED_KEEP_MS } from "./clientCaseLinks";
import { TEAM_MAX } from "./team";

/** Rows one account holds at most: its live team and the ended ones still on its list, which make room, oldest first. */
export const TEAM_ROWS_MAX = TEAM_MAX * 5;

export async function teamOf(ctx: QueryCtx | MutationCtx, firmId: Id<"users">): Promise<Doc<"teamMembers">[]> {
  return await ctx.db
    .query("teamMembers")
    .withIndex("by_firmId", (q) => q.eq("firmId", firmId))
    .take(TEAM_ROWS_MAX);
}

/** What a place that ended keeps: that it did, how and when. The address, the key and the colleague's account go. */
export function endedPlace(endedBy: "colleague" | "expired", now: number) {
  return {
    state: "ended" as const,
    endedBy,
    endedAt: now,
    expiresAt: now + ENDED_KEEP_MS,
    // Patching a field to undefined deletes it.
    email: undefined,
    tokenHash: undefined,
    memberId: undefined,
    working: undefined,
  };
}

/** An account's part in any team when it goes: its own team's rows, and its place on another's. */
export async function teamGoesWithAccount(ctx: MutationCtx, userId: Id<"users">): Promise<number> {
  let n = 0;
  for await (const row of ctx.db.query("teamMembers").withIndex("by_firmId", (q) => q.eq("firmId", userId))) {
    await ctx.db.delete("teamMembers", row._id);
    n += 1;
  }
  const places = await ctx.db
    .query("teamMembers")
    .withIndex("by_memberId", (q) => q.eq("memberId", userId))
    .collect();
  for (const row of places) {
    await ctx.db.patch("teamMembers", row._id, endedPlace("colleague", Date.now()));
    n += 1;
  }
  return n;
}
