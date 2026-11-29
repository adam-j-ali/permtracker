/**
 * Mutation-side helpers for a receipt's browser notifications (convex/uscisPushAlerts.ts), shared with the email
 * watch's module (convex/uscisAlerts.ts), which records what the checker found and retires old receipts.
 *
 * An open row holds its receipt in `uscisReceipts` exactly as a confirmed email watch does (one of its `watchers`),
 * so the checker asks USCIS about it; closing a row lets go of the receipt (`dropWatcher`). A closed row is kept,
 * marked, and deleted 90 days on (convex/retention.ts), as the case and bulletin notifications are.
 */
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { dropWatcher } from "./uscisWatchStore";

type Reader = Pick<QueryCtx, "db">;

/** Open rows read for one receipt: past this many browsers on one receipt, the rest wait for the next check. */
export const OPEN_ROWS_READ = 500;

export async function openPushRows(ctx: Reader, receipt: string): Promise<Doc<"uscisPushAlerts">[]> {
  return await ctx.db
    .query("uscisPushAlerts")
    .withIndex("by_receipt_closed", (q) => q.eq("receipt", receipt).eq("closedAt", undefined))
    .take(OPEN_ROWS_READ);
}

/** Close one row and let go of its receipt. A row already closed is left as it is. */
export async function closePushRow(ctx: MutationCtx, row: Doc<"uscisPushAlerts">): Promise<boolean> {
  if (row.closedAt !== undefined) return false;
  await ctx.db.patch(row._id, { closedAt: Date.now() });
  await dropWatcher(ctx, row.receipt);
  return true;
}

/**
 * What the checker found for `receipt`, as its browser notifications read it. A row with no baseline yet takes this
 * status silently. True when any open row was last told a different status: a notification is owed.
 */
export async function pushOwed(ctx: MutationCtx, receipt: string, status: string): Promise<boolean> {
  let owed = false;
  for (const row of await openPushRows(ctx, receipt)) {
    if (row.lastSeenStatus === undefined) {
      await ctx.db.patch(row._id, { lastSeenStatus: status, lastCheckedAt: Date.now() });
      continue;
    }
    if (row.lastSeenStatus !== status) owed = true;
  }
  return owed;
}

/** A receipt decided a year ago with nothing new: its browser notifications end with its email watches. */
export async function retirePushRows(ctx: MutationCtx, receipt: string): Promise<number> {
  let closed = 0;
  for (const row of await openPushRows(ctx, receipt)) if (await closePushRow(ctx, row)) closed++;
  return closed;
}
