/**
 * Ends an account's connected apps and the codes not yet used: the one step every way of ending access takes.
 */
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function endConnectedApps(ctx: MutationCtx, userId: Id<"users">, madeBefore = Infinity): Promise<void> {
  for (const table of ["connectorGrants", "connectorCodes"] as const) {
    const rows = await ctx.db
      .query(table)
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    for (const row of rows) if (row._creationTime <= madeBefore) await ctx.db.delete(row._id);
  }
}
