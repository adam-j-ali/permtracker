/**
 * Which employers an account's Monday email speaks for (convex/lib/employerWeek.ts): the ones its own address follows,
 * confirmed and not stopped, and, for someone managing cases, the ones on its live cases, by their DOL case numbers.
 * Read by the Monday send only while employerWeekOpen(). The numbers stay on the server: the email gets sentences.
 */
import { v } from "convex/values";

import { internalQuery } from "./_generated/server";
import { dolNumberKey } from "./lib/dolCaseNumber";
import { followKind } from "./lib/followKinds";

const FOLLOWS_READ = 200;
/** The case numbers looked up for one account: two placeholders each in one statement. */
export const CASE_NUMBERS_READ = 400;

export const sourcesFor = internalQuery({
  args: { userId: v.id("users"), email: v.string(), withCases: v.boolean() },
  returns: v.object({ followed: v.array(v.string()), caseNumbers: v.array(v.string()) }),
  handler: async (ctx, { userId, email, withCases }) => {
    const follows = await ctx.db
      .query("employerAlerts")
      .withIndex("by_email", (q) => q.eq("email", email.trim().toLowerCase()))
      .take(FOLLOWS_READ);
    const followed = follows
      .filter((f) => f.confirmedAt !== undefined && f.unsubscribedAt === undefined && followKind(f.slug) === "employer")
      .map((f) => f.slug);
    const numbers = new Set<string>();
    if (withCases) {
      for await (const c of ctx.db.query("cases").withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))) {
        if (c.caseStatus === "closed" || c.isSample === true) continue;
        const n = dolNumberKey(c.caseNumber);
        if (n) numbers.add(n);
        if (numbers.size >= CASE_NUMBERS_READ) break;
      }
    }
    return { followed: [...new Set(followed)], caseNumbers: [...numbers] };
  },
});
