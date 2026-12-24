/**
 * One sweep for alerts a case started whose number no live case of the account holds any more: those left by cases
 * deleted, or numbers changed, before `stopAlertsLeavingCase` (convex/lib/caseAlertsLeaving.ts) ran on every delete
 * and edit. Run once by hand (`npx convex run caseAlertsCleanup:endOrphanCaseAlerts --prod`); it pages itself.
 */
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { internalMutation } from "./_generated/server";
import { normaliseFlagCaseNumber } from "../src/lib/flagCaseNumber";
import { disableForEmail } from "./emailPrefs";
import { CASE_SOURCES } from "./lib/caseAlertsLeaving";
import { alertedReceiptsOf } from "./lib/caseReceipts";

const PAGE = 100;

/** Every number the account's live cases hold, receipts and DOL numbers alike, upper-cased. */
async function heldBy(ctx: MutationCtx, email: string): Promise<Set<string> | null> {
  const user = await ctx.db.query("users").withIndex("email", (q) => q.eq("email", email)).first();
  if (!user) return null;
  const held = new Set<string>();
  for await (const c of ctx.db.query("cases").withIndex("by_user_id", (q) => q.eq("userId", user._id as Id<"users">))) {
    if (c.deletedAt !== undefined) continue;
    for (const r of alertedReceiptsOf(c)) held.add(r.receipt);
    for (const raw of [c.caseNumber, c.pwdCaseNumber]) {
      const ref = typeof raw === "string" && raw.length <= 64 ? normaliseFlagCaseNumber(raw) : null;
      if (ref) held.add(ref.caseNumber);
    }
  }
  return held;
}

export const endOrphanCaseAlerts = internalMutation({
  args: { table: v.optional(v.union(v.literal("uscis"), v.literal("case"))), cursor: v.optional(v.union(v.string(), v.null())), ended: v.optional(v.number()) },
  returns: v.object({ ended: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    const table = args.table ?? "uscis";
    let ended = 0;
    const page =
      table === "uscis"
        ? await ctx.db.query("uscisWatches").paginate({ cursor: args.cursor ?? null, numItems: PAGE })
        : await ctx.db.query("caseStatusAlerts").paginate({ cursor: args.cursor ?? null, numItems: PAGE });
    const cache = new Map<string, Set<string> | null>();
    for (const row of page.page) {
      if (!CASE_SOURCES.has(row.source ?? "")) continue;
      if ("unsubscribedAt" in row && row.unsubscribedAt !== undefined) continue;
      if (!cache.has(row.email)) cache.set(row.email, await heldBy(ctx, row.email));
      const held = cache.get(row.email);
      // An address with no account here keeps its alert: it isn't a case's to end.
      if (!held) continue;
      const number = "receipt" in row ? row.receipt : row.caseNumber;
      if (held.has(number)) continue;
      await disableForEmail(ctx, row.email, table, row._id);
      ended++;
    }
    const total = (args.ended ?? 0) + ended;
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.caseAlertsCleanup.endOrphanCaseAlerts, { table, cursor: page.continueCursor, ended: total });
    } else if (table === "uscis") {
      console.log(`endOrphanCaseAlerts: ${total} receipt alert(s) ended; DOL follows next`);
      await ctx.scheduler.runAfter(0, internal.caseAlertsCleanup.endOrphanCaseAlerts, { table: "case", cursor: null, ended: 0 });
    } else {
      console.log(`endOrphanCaseAlerts: ${total} DOL case follow(s) ended`);
    }
    return { ended, done: page.isDone };
  },
});
