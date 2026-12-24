/**
 * A signed-in person's own numbers, for the public site's lookup boxes to offer first (src/app/api/my-numbers): the
 * DOL case numbers, USCIS receipts and bulletin lines on their own saved cases, each with a short label.
 *
 * The account is the caller's session and nothing else: the query takes no argument, so it can't be pointed at
 * another account's cases. Signed out, it answers null.
 *
 * @module
 */

import { v } from "convex/values";

import { query } from "./_generated/server";
import { getCurrentUserIdOrNull } from "./lib/auth";
import { OWN_CASES_READ, ownNumbersOf } from "./lib/ownNumbers";

const numberValidator = v.object({ number: v.string(), label: v.string(), caseId: v.id("cases") });

const lineValidator = v.object({
  category: v.union(...(["EB1", "EB2", "EB3", "EW3", "EB4", "EB5"] as const).map((c) => v.literal(c))),
  country: v.union(...(["worldwide", "china", "india", "mexico", "philippines"] as const).map((c) => v.literal(c))),
  priorityDate: v.union(v.string(), v.null()),
  label: v.string(),
});

export const ownNumbersValidator = v.object({
  cases: v.array(numberValidator),
  receipts: v.array(numberValidator),
  lines: v.array(lineValidator),
});

/** The caller's own numbers, newest cases first; null when signed out. */
export const mine = query({
  args: {},
  returns: v.union(ownNumbersValidator, v.null()),
  handler: async (ctx) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    if (userId === null) return null;
    const cases = await ctx.db
      .query("cases")
      .withIndex("by_user_and_deleted", (q) => q.eq("userId", userId).eq("deletedAt", undefined))
      .order("desc")
      .take(OWN_CASES_READ);
    return ownNumbersOf(cases);
  },
});
