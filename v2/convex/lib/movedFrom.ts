/**
 * Where an address's mail went when its account moved to another one, for the 7 days the move can be undone
 * (convex/emailMove.ts). A stop from an email the old address got still has to stop that mail, and nobody may open an
 * account with the old address while the undo could need it back.
 */
import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** The newest change away from `email` that can still be undone. */
export async function openMoveFrom(ctx: Pick<QueryCtx, "db">, email: string): Promise<Doc<"emailMoves"> | null> {
  const rows = await ctx.db
    .query("emailMoves")
    .withIndex("by_from", (q) => q.eq("from", email))
    .order("desc")
    .take(10);
  return rows.find((r) => r.undoUntil > Date.now()) ?? null;
}

/** Whether the address is held for an account that just moved off it: only that account may take it back. */
export async function heldForUndo(ctx: Pick<QueryCtx, "db">, email: string, asking?: Id<"users">): Promise<boolean> {
  const move = await openMoveFrom(ctx, email);
  return move !== null && move.userId !== asking;
}

/** Every address a stop signed for `email` reaches: itself, and where its account's mail goes now. */
export async function stopsReach(ctx: Pick<QueryCtx, "db">, email: string): Promise<string[]> {
  const move = await openMoveFrom(ctx, email);
  const now = move ? (await ctx.db.get(move.userId))?.email : undefined;
  return now && now !== email ? [email, now] : [email];
}
