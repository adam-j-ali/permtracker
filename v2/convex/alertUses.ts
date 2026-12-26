/** The question an alert carries about a new thing it could tell, and the yes to it (convex/lib/alertUses.ts). */
import { v } from "convex/values";

import type { Doc } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { alertUseOpen, alertUsePurpose, alertUseRow, alertUseValidator, emailCovered, takeOffer } from "./lib/alertUses";
import { POLICY_ACCEPT_IP_LIMIT } from "./lib/policyConsent";
import { consentKey } from "./lib/policyConsentStore";
import { checkAndRecordRateLimit } from "./lib/rateLimit";
import { verifyUnsubscribeToken } from "./lib/unsubscribeToken";

/** Whether the case alert about to go may ask about the application that may follow it. Takes one of the address's asks. */
export const askAboutNext = internalMutation({
  args: { id: v.id("caseStatusAlerts") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const row = await ctx.db.get(id);
    if (!row || !alertUseOpen("seasonalNext", row.caseNumber) || (await emailCovered(ctx, row, "seasonalNext"))) return false;
    return await takeOffer(ctx, row.email, "seasonalNext");
  },
});

/** The same for a receipt alert, about new dates: asked when any of the address's receipts in it isn't covered. */
export const askAboutDates = internalMutation({
  args: { ids: v.array(v.id("uscisWatches")) },
  returns: v.boolean(),
  handler: async (ctx, { ids }) => {
    if (!alertUseOpen("receiptDate")) return false;
    for (const id of ids) {
      const row = await ctx.db.get(id);
      if (row && !(await emailCovered(ctx, row, "receiptDate"))) return await takeOffer(ctx, row.email, "receiptDate");
    }
    return false;
  },
});

/**
 * The button on the link's page. New dates count from the yes: each receipt the address follows takes the date it shows
 * now as told, so agreeing never sends the dates that moved before it. Failed signatures are limited by caller, as the
 * policy's own accept link is.
 */
export const agree = internalMutation({
  args: { token: v.string(), use: alertUseValidator, ip: v.string() },
  returns: v.union(v.literal("agreed"), v.literal("already"), v.literal("bad"), v.literal("throttled")),
  handler: async (ctx, { token, use, ip }) => {
    const secret = process.env.UNSUBSCRIBE_SECRET;
    if (!secret) throw new Error("UNSUBSCRIBE_SECRET is not configured");
    const email = token ? await verifyUnsubscribeToken(token.slice(0, 512), secret, alertUsePurpose(use)) : null;
    if (!email) {
      const from = ip.slice(0, 64).trim();
      if (from && from !== "unknown" && !(await checkAndRecordRateLimit(ctx, from, "alert_use_ip", POLICY_ACCEPT_IP_LIMIT)).allowed) return "throttled";
      return "bad";
    }
    const row = await alertUseRow(ctx, email, use);
    if (row?.agreedAt !== undefined) return "already";
    if (row) await ctx.db.patch(row._id, { agreedAt: Date.now() });
    else await ctx.db.insert("alertUseConsents", { key: await consentKey(email), use, shown: 0, agreedAt: Date.now() });
    if (use === "receiptDate") {
      const watches: Doc<"uscisWatches">[] = await ctx.db.query("uscisWatches").withIndex("by_email", (q) => q.eq("email", email)).collect();
      for (const w of watches) {
        const held = await ctx.db.query("uscisReceipts").withIndex("by_receipt", (q) => q.eq("receipt", w.receipt)).first();
        if (held?.uscisOn && held.status === w.lastAlertedStatus && held.uscisOn !== w.lastAlertedOn) await ctx.db.patch(w._id, { lastAlertedOn: held.uscisOn });
      }
    }
    return "agreed";
  },
});
