/**
 * One pass for accounts made from Dec 10 2026 (COUNT_CASES_DEFAULT_FROM) whose profile was made by a path that left out
 * the account's creation time, so counting stayed unset: it's switched on as the default says, unless the person has
 * answered the question or set the switch themselves.
 */
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { COUNT_CASES_DEFAULT_FROM } from "./lib/userDefaults";

export const applyCountDefault = internalMutation({
  args: {},
  returns: v.object({ read: v.number(), switched: v.number() }),
  handler: async (ctx) => {
    const users = await ctx.db
      .query("users")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", COUNT_CASES_DEFAULT_FROM))
      .take(1000);
    let switched = 0;
    for (const u of users) {
      const profile = await ctx.db
        .query("userProfiles")
        .withIndex("by_user_id", (q) => q.eq("userId", u._id))
        .unique();
      if (!profile || profile.countCaseDates !== undefined || profile.countCaseDatesAskedAt !== undefined) continue;
      await ctx.db.patch(profile._id, { countCaseDates: true, countCaseDatesAt: Date.now() });
      switched++;
    }
    return { read: users.length, switched };
  },
});
