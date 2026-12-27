/**
 * What "Delete now" in Settings asks before it deletes the account without waiting out the 30 days: who's there
 * (convex/lib/provenNow.ts). The deletion is `immediateAccountDeletion` in convex/users.ts, which asks the same again.
 */
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { action, internalQuery, query, type QueryCtx } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { askingNow, hasPassword, refuseUnproven, type Asking, type Unproven } from "./lib/provenNow";

async function signedIn(ctx: QueryCtx) {
  const userId = await getCurrentUserIdOrNull(ctx);
  return userId ? await ctx.db.get(userId) : null;
}

/** Whether the dialog shows a password box, and the address it names beside "Sign in with Google again". */
export const asks = query({
  args: {},
  returns: v.union(v.null(), v.object({ email: v.string(), hasPassword: v.boolean() })),
  handler: async (ctx) => {
    const user = await signedIn(ctx);
    return user && { email: user.email ?? "", hasPassword: await hasPassword(ctx, user._id) };
  },
});

export const who = internalQuery({
  args: {},
  returns: v.union(v.null(), v.object({ email: v.string(), hasPassword: v.boolean(), fresh: v.boolean() })),
  handler: async (ctx) => {
    const user = await signedIn(ctx);
    return user && (await askingNow(ctx, { _id: user._id, email: user.email ?? "" }));
  },
});

/** The answer before anything is deleted, so a wrong password is said at its box and the page carries on. */
export const check = action({
  args: { password: v.optional(v.string()) },
  returns: v.union(v.null(), v.object({ why: v.union(v.literal("password"), v.literal("signin")), message: v.string() })),
  handler: async (ctx, { password }): Promise<Unproven | null> => {
    const me: Asking | null = await ctx.runQuery(internal.deleteNow.who, {});
    return me ? await refuseUnproven(ctx, me, password) : { why: "signin", message: "Your session ended. Sign in again first." };
  },
});
