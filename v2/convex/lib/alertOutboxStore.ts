/**
 * Mutation-side helpers for `alertOutbox`, shared by every opt-out path.
 *
 * An item waiting in the outbox was built while its subscription was live.
 * If the person turns that subscription off before the bundle goes, sending
 * it anyway would be mail they just said no to, so every opt-out drops what
 * is still waiting for the rows it touched.
 */

import { isNotificationRef } from "./notificationHelpers";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { reminderRef } from "./reminderRecipients";
import type { AlertKind } from "./alertKinds";

type Kind = AlertKind;

/**
 * Drop queued items for an address: every kind, one kind, or one row.
 *
 * `scope` is `"all"`, a kind, or a full `<kind>:<id>` ref. Returns how many
 * were dropped. Bounded: an address holds at most a few dozen live
 * subscriptions, and the outbox holds at most one item per subscription per
 * sweep between bundles.
 */
export async function dropQueued(
  ctx: MutationCtx,
  email: string,
  scope: "all" | Kind | `${Kind}:${string}`,
  /** False for a newer send superseding older items: the retry it just queued is its own. */
  opts: { retries?: boolean } = {},
): Promise<number> {
  let dropped = 0;
  for await (const row of ctx.db
    .query("alertOutbox")
    .withIndex("by_email_status", (q) => q.eq("email", email).eq("status", "queued"))) {
    // A row's ref may carry more after its id (a block's news keys, `block:<id>:m25:all`), so a row's scope also
    // matches as a prefix ending at a colon, as the retry queue's match below does.
    const matches =
      scope === "all" || scope === row.kind || scope === row.ref || row.ref.startsWith(`${scope}:`);
    if (!matches) continue;
    await ctx.db.patch(row._id, { status: "dropped", html: undefined, text: undefined });
    dropped += 1;
  }
  // The same email can be waiting in the retry queue instead (a send that hit
  // the day's ceiling or failed): an opt-out drops it there too, by its refs.
  if (opts.retries === false) return dropped;
  dropped += await dropRetries(ctx, email, (r) =>
    (r.refs ?? []).some((ref) => (scope === "all" ? !isNotificationRef(ref) : ref === scope || ref.startsWith(`${scope}:`))),
  );
  return dropped;
}

/**
 * Delete waiting retries addressed to `email` that `matches` picks. Bounded:
 * one address holds a handful of waiting sends at most.
 */
export async function dropRetries(
  ctx: MutationCtx,
  email: string,
  matches: (row: Doc<"emailRetries">) => boolean,
): Promise<number> {
  let dropped = 0;
  for await (const row of ctx.db.query("emailRetries").withIndex("by_to", (q) => q.eq("to", email))) {
    if (!matches(row)) continue;
    await ctx.db.delete(row._id);
    dropped += 1;
  }
  return dropped;
}

/**
 * Delete what's waiting in the retry queue for a case's second reminder recipient (convex/reminderRecipients.ts):
 * its invitation or a day's reminders, by the row's ref. Every path that stops, removes or deletes the row calls this
 * first, while the address is still known, so a person who's gone gets nothing a retry kept.
 */
export async function dropReminderRetries(
  ctx: MutationCtx,
  row: { _id: string; email?: string },
): Promise<number> {
  if (!row.email) return 0;
  const ref = reminderRef(row._id);
  return await dropRetries(ctx, row.email, (r) => (r.refs ?? []).includes(ref));
}
