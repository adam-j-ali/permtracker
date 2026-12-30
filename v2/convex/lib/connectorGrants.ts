/**
 * The one way a connection ends: its row goes, and the site is told to drop its minute's copy of the token at once.
 * Every path that ends one comes through here.
 */
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function endGrants(ctx: MutationCtx, grants: readonly Doc<"connectorGrants">[]): Promise<void> {
  if (grants.length === 0) return;
  for (const grant of grants) await ctx.db.delete(grant._id);
  await ctx.scheduler.runAfter(0, internal.apiKeys.pushRevoke, { keyIds: grants.map((g) => g.appId) });
}

export const endGrant = (ctx: MutationCtx, grant: Doc<"connectorGrants">) => endGrants(ctx, [grant]);

/**
 * Every connection an account has, and every code not yet traded. All of them, whenever they were made: a session that
 * is being ended could allow an app after the moment it's ended from, and that connection must not outlive it.
 */
export async function endConnectedApps(ctx: MutationCtx, userId: Id<"users">): Promise<void> {
  const codes = await ctx.db
    .query("connectorCodes")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const code of codes) await ctx.db.delete(code._id);
  await endGrants(
    ctx,
    await ctx.db
      .query("connectorGrants")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect(),
  );
}
