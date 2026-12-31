import type { Doc, Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

/** The case, when it's this person's and not deleted. */
export async function ownedCase(ctx: QueryCtx, userId: Id<"users">, caseId: Id<"cases">): Promise<Doc<"cases"> | null> {
  const c = await ctx.db.get("cases", caseId);
  return c && c.userId === userId && !c.deletedAt ? c : null;
}
