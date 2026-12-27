/**
 * The sign-up and sign-in codes whose address refused them for good, by the tag their email carried
 * (convex/lib/codeTag.ts): no address and no account. The page that asked for the code hears it by its own key and offers
 * the email box again. Deleted after a day (convex/retention.ts).
 */
import { v } from "convex/values";

import { internalMutation, query } from "./_generated/server";
import { codeTagOf } from "./lib/codeTag";

/** Whether the code sent for this page's key was refused. False for a key we don't know, too. */
export const refused = query({
  args: { key: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { key }) => {
    const tag = await codeTagOf(key);
    if (!tag) return false;
    return (await ctx.db.query("refusedCodes").withIndex("by_tag", (q) => q.eq("tag", tag)).first()) !== null;
  },
});

/** Resend said so (POST /resend-inbound). It repeats an event it isn't sure we heard. */
export const note = internalMutation({
  args: { tag: v.string() },
  returns: v.null(),
  handler: async (ctx, { tag }) => {
    const known = await ctx.db.query("refusedCodes").withIndex("by_tag", (q) => q.eq("tag", tag)).first();
    if (!known) await ctx.db.insert("refusedCodes", { tag });
    return null;
  },
});
