/**
 * The range the Monday email last gave for each road's pending step, kept so the next one can say that it moved
 * (convex/lib/emailedEstimate.ts). One row per case. Written only by the Monday send, and only while its switch is on.
 */
import { v } from "convex/values";

import { internalMutation, internalQuery } from "./_generated/server";
import { estimateMovedOpen, type EmailedEstimate } from "./lib/emailedEstimate";

const fields = { step: v.string(), basis: v.string(), from: v.string(), to: v.string(), on: v.string() };

/** The last range told for one of the account's cases, or null. */
export const lastFor = internalQuery({
  args: { userId: v.id("users"), caseId: v.id("cases") },
  returns: v.union(v.object(fields), v.null()),
  handler: async (ctx, { userId, caseId }): Promise<EmailedEstimate | null> => {
    if (!estimateMovedOpen()) return null;
    const row = await ctx.db.query("emailedEstimates").withIndex("by_case", (q) => q.eq("caseId", caseId)).first();
    return row && row.userId === userId ? { step: row.step, basis: row.basis, from: row.from, to: row.to, on: row.on } : null;
  },
});

/** Keep the ranges an email gave, each replacing its case's last. */
export const keep = internalMutation({
  args: { userId: v.id("users"), told: v.array(v.object({ caseId: v.id("cases"), ...fields })) },
  returns: v.null(),
  handler: async (ctx, { userId, told }) => {
    if (!estimateMovedOpen()) return null;
    for (const { caseId, ...estimate } of told) {
      const c = await ctx.db.get(caseId);
      if (!c || c.userId !== userId || c.deletedAt !== undefined) continue;
      const row = await ctx.db.query("emailedEstimates").withIndex("by_case", (q) => q.eq("caseId", caseId)).first();
      if (row) await ctx.db.patch(row._id, estimate);
      else await ctx.db.insert("emailedEstimates", { userId, caseId, ...estimate });
    }
    return null;
  },
});
