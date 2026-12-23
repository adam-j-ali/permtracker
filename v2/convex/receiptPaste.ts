/**
 * Following many USCIS receipts at once: a signed-in account pastes the numbers, and each one's changes are emailed to
 * the account's own address, already proved at sign-in (RECEIPT_PASTE_OPEN, off until its Privacy Policy line is live).
 * The same table, checker, email and stop as every receipt alert (convex/uscisAlerts.ts). A number later saved on a case
 * keeps its alert and moves from "Followed by email" to that case (caseReceipts.mine).
 */
import { ConvexError, v } from "convex/values";

import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { accountEmail, turnOnWatch } from "./caseReceipts";
import { getCurrentUserId, getCurrentUserIdOrNull, isEmailVerified } from "./lib/auth";
import { receiptsOfCase } from "./lib/caseReceipts";
import { recordConsentAtConfirm } from "./lib/policyConsentStore";
import { MAX_PASTED_RECEIPTS, MAX_RECEIPTS_A_PASTE, PASTE_SOURCE, receiptPasteOpen } from "./lib/receiptPaste";
import { MAX_RECEIPTS_ON_SAVED_CASES, watchableReceipt } from "./lib/uscisWatch";
import { readUserCases } from "./lib/userCases";
import { adoptWatch, watchesFor } from "./lib/uscisWatchStore";
import { rateLimiter } from "./rateLimitConfig";

/**
 * How many more numbers an address may paste: its own limit for pasted ones, inside its limit for everything. A pasted
 * number now saved on one of the account's cases is that case's, so it no longer counts as pasted; it still counts once
 * in the total.
 */
async function roomLeft(ctx: QueryCtx, userId: Id<"users">, rows: readonly { source?: string; receipt: string }[]): Promise<number> {
  const listed = rows.filter((r) => r.source === PASTE_SOURCE);
  const onCases = new Set(listed.length > 0 ? (await readUserCases(ctx, userId)).cases.flatMap((c) => receiptsOfCase(c).map((r) => r.receipt)) : []);
  const pasted = listed.filter((r) => !onCases.has(r.receipt)).length;
  return Math.max(0, Math.min(MAX_PASTED_RECEIPTS - pasted, MAX_RECEIPTS_ON_SAVED_CASES - rows.length));
}

/** What the paste box needs, or null while there's no box to show: signed out, switched off, or no address. */
export const room = query({
  args: {},
  returns: v.union(v.object({ email: v.string(), verified: v.boolean(), left: v.number() }), v.null()),
  handler: async (ctx) => {
    if (!receiptPasteOpen()) return null;
    const userId = await getCurrentUserIdOrNull(ctx);
    const email = userId && (await accountEmail(ctx, userId));
    if (!userId || !email) return null;
    const verified = await isEmailVerified(ctx, userId);
    // An address anyone could have typed: its follows are its owner's, so not even their count is told.
    return { email, verified, left: verified ? await roomLeft(ctx, userId, await watchesFor(ctx, email)) : 0 };
  },
});

/** Follow each pasted number. Says how many started, were followed already, couldn't be read, or found no room. */
export const add = mutation({
  args: { receipts: v.array(v.string()) },
  returns: v.object({
    added: v.number(),
    already: v.number(),
    unreadable: v.number(),
    /** Past the account's own limits. */
    overLimit: v.number(),
    /** New to the site while it watches as many receipts as it can. */
    full: v.number(),
  }),
  handler: async (ctx, args) => {
    if (!receiptPasteOpen()) throw new ConvexError("Pasting receipt numbers isn't open yet.");
    const userId = await getCurrentUserId(ctx);
    if (args.receipts.length > MAX_RECEIPTS_A_PASTE) {
      throw new ConvexError(`Paste up to ${MAX_RECEIPTS_A_PASTE} receipt numbers at a time.`);
    }
    await rateLimiter.limit(ctx, "caseUpdate", { key: userId, throws: true });
    const email = await accountEmail(ctx, userId);
    if (!email) throw new ConvexError("Your account has no email address we can send alerts to.");
    if (!(await isEmailVerified(ctx, userId))) throw new ConvexError("Confirm your account's email address first, then paste your numbers.");

    // One read of the address's follows for the whole paste, never one a number.
    const rows = await watchesFor(ctx, email);
    const byReceipt = new Map(rows.map((r) => [r.receipt, r]));
    let left = await roomLeft(ctx, userId, rows);
    const out = { added: 0, already: 0, unreadable: 0, overLimit: 0, full: 0 };
    const seen = new Set<string>();
    for (const typed of args.receipts) {
      const receipt = watchableReceipt(typed);
      if (!receipt) out.unreadable += 1;
      if (!receipt || seen.has(receipt)) continue;
      seen.add(receipt);
      const existing = byReceipt.get(receipt);
      if (existing) await adoptWatch(ctx, existing, PASTE_SOURCE);
      if (existing?.confirmedAt !== undefined) out.already += 1;
      else if (!existing && left === 0) out.overLimit += 1;
      else if (!(await turnOnWatch(ctx, email, receipt, PASTE_SOURCE, existing ?? null))) out.full += 1;
      else {
        out.added += 1;
        if (!existing) left -= 1;
      }
    }
    if (out.added > 0) await recordConsentAtConfirm(ctx, email);
    return out;
  },
});
