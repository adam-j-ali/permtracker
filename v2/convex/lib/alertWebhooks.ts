/**
 * USCIS receipt alerts and block follows, told to an API account's webhooks too.
 *
 * A receipt alert (convex/uscisAlerts.ts) or a block follow (convex/blockAlerts.ts) belongs to an email address. An
 * API account owns the ones made out to the address its user proved at sign-in, the same rule /v1/watches lists them
 * by (`provedEmail`). Its endpoints that ask for receipt.status_changed or receipt_block.updated hear of them:
 *
 * - only a confirmed alert: a receipt's watch with `confirmedAt`, a follow that's live (confirmed, not stopped, no
 *   staged change waiting for its click);
 * - only that account's endpoints: the event names the account, and `enqueueEvent` queues it to that account's own
 *   endpoints that subscribed to the type, under the plan's webhooks, signed, retried and logged like every other;
 * - never the address: the payload carries the receipt or the block and USCIS's or our words about it.
 *
 * The events are recorded in the same transaction as the status or the counts they report (the checker's results,
 * the server's block update), apart from the email's own sends: a spent email pool or an address that bounces holds
 * back nothing here. The Privacy Policy says so where it describes webhooks ("the receipt alerts and block follows you
 * confirm can also be sent to your webhook addresses").
 */
import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { isEmailVerified } from "./auth";
import { isPlausibleEmail } from "./emailShape";
import type { BlockNewsKind, WebhookEvent } from "./webhookSign";

/** Endpoints read to find who asks for an event: far more than exist (a handful per account, 5 on Plus). */
const ENDPOINTS_READ = 2000;

/**
 * The address an account's user proved at sign-in, the only one its alerts go to; null when it has none. Same rule
 * as Settings' list (emailPrefs.accountEmail): an address never proved may be someone else's.
 */
export async function provedEmail(ctx: QueryCtx, userId: Id<"users">): Promise<string | null> {
  const user = await ctx.db.get(userId);
  const email = user?.email?.trim().toLowerCase();
  if (!user || user.deletedAt || !email || !isPlausibleEmail(email)) return null;
  return (await isEmailVerified(ctx, userId)) ? email : null;
}

/**
 * Each proved address an endpoint asking for `type` belongs to, with its accounts (one, all but always). Read once a
 * run, and only when a run has something to tell: endpoints are few, so the walk is short.
 */
export async function hookAccountsByEmail(ctx: QueryCtx, type: WebhookEvent): Promise<Map<string, string[]>> {
  const accounts = new Set<string>();
  for (const e of await ctx.db.query("webhookEndpoints").take(ENDPOINTS_READ)) {
    if (e.events.includes(type)) accounts.add(e.account);
  }
  const out = new Map<string, string[]>();
  for (const account of accounts) {
    const acct = await ctx.db
      .query("apiAccounts")
      .withIndex("by_account", (q) => q.eq("account", account))
      .unique();
    if (!acct) continue;
    const email = await provedEmail(ctx, acct.userId);
    if (email) out.set(email, [...(out.get(email) ?? []), account]);
  }
  return out;
}

/** A follow's news keys ("every", "m50:I-765", "week:2026-11-30") as the event names them. */
export function blockNewsKinds(keys: readonly string[]): BlockNewsKind[] {
  const out: BlockNewsKind[] = [];
  for (const k of keys) {
    if (k === "every") out.push("every_checked");
    else if (k.startsWith("week:")) out.push("weekly_summary");
    else {
      const m = /^m(25|50|75):/.exec(k);
      if (m) out.push(`approved_past_${m[1] as "25" | "50" | "75"}`);
    }
  }
  return out;
}
