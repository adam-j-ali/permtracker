import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { isEmailVerified } from "./auth";

/**
 * The one firm whose page an account holds, by a verified claim on the account's own confirmed address, read now, so a
 * claim taken back stops naming it. Null for an address with claims on more than one firm, or none.
 */
export async function accountFirm(ctx: QueryCtx | MutationCtx, user: Doc<"users">): Promise<{ name: string; slug: string } | null> {
  if (!user.email || !(await isEmailVerified(ctx, user._id))) return null;
  const email = user.email.trim().toLowerCase();
  const claims = await ctx.db
    .query("firmClaims")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(50);
  const held = claims.filter((x) => x.status === "verified");
  return held.length === 1 ? { name: held[0]!.firmName, slug: held[0]!.slug } : null;
}
