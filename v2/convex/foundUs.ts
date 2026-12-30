/**
 * How an account found the site: the browser's record, saved once at sign-up, and the answer to "How did you hear about
 * us?". Both are the signed-in person's own writes on their own profile; convex/lib/visit.ts holds what may be kept.
 */
import { v } from "convex/values";

import { mutation, type MutationCtx } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { heardValidator, visitFields } from "./lib/foundUs";
import { cleanVisit, isNewAccount } from "./lib/visit";

async function ownProfile(ctx: MutationCtx) {
  const userId = await getCurrentUserIdOrNull(ctx);
  if (!userId) return null;
  return await ctx.db
    .query("userProfiles")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .unique();
}

export const saveVisit = mutation({
  args: visitFields,
  returns: v.null(),
  handler: async (ctx, args) => {
    const profile = await ownProfile(ctx);
    // Once, at sign-up, and never for an account with usage analytics off.
    if (!profile || profile.analyticsOff === true || profile.foundUs?.firstDay || !isNewAccount(profile.createdAt, Date.now())) {
      return null;
    }
    const visit = cleanVisit(args);
    if (visit.firstDay) await ctx.db.patch(profile._id, { foundUs: { ...profile.foundUs, ...visit } });
    return null;
  },
});

export const answerHeard = mutation({
  args: { heard: heardValidator },
  returns: v.null(),
  handler: async (ctx, { heard }) => {
    const profile = await ownProfile(ctx);
    if (profile && !profile.foundUs?.heard) await ctx.db.patch(profile._id, { foundUs: { ...profile.foundUs, heard } });
    return null;
  },
});
