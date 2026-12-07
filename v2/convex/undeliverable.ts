/**
 * Stop mailing an address that can't take mail.
 *
 * Two things say so. Resend, by webhook, when an address hard-bounces, is marked as spam or sits on its suppression
 * list (convex/lib/resendEvents.ts, read in POST /resend-inbound); from then on Resend accepts each send and never
 * delivers it, so without this every alert to the address counted as sent, spent its pool's unit and kept its follow
 * live for good. And our own blocklist (convex/lib/emailBlocklist.ts), when an alert is refused for it
 * (convex/lib/alertDelivery.ts); without this the refused alert stayed owed and was tried, and charged, on every run.
 *
 * Each turns off every list mail to the address the way account deletion does (`stopListMail`): every alert
 * tombstoned or, for a USCIS receipt, deleted, the news and the digest off, what was waiting dropped. Account mail, a
 * browser's notifications and Telegram messages don't go by email and are left alone. Signing up again, and confirming,
 * turns an alert back on.
 *
 * @module convex/undeliverable
 */
import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { stopListMail } from "./lib/listMailOff";
import { createLogger } from "./lib/logging";
import { MAX_ADDRESSES } from "./lib/resendEvents";

const log = createLogger("Undeliverable");

export const reasonValidator = v.union(
  v.literal("bounce"),
  v.literal("complaint"),
  v.literal("suppressed"),
  v.literal("blocked"),
);

export const stopMailTo = internalMutation({
  args: { emails: v.array(v.string()), reason: reasonValidator },
  returns: v.object({ subscriptions: v.number() }),
  handler: async (ctx, args) => {
    const now = Date.now();
    let subscriptions = 0;
    for (const raw of args.emails.slice(0, MAX_ADDRESSES)) {
      const email = raw.trim().toLowerCase();
      if (!email) continue;
      const stopped = await stopListMail(ctx, email, now);
      subscriptions += stopped.subscriptions;
    }
    // Counts only: an address never goes to the log.
    log.info("list mail stopped for an address that can't take mail", { reason: args.reason, subscriptions });
    return { subscriptions };
  },
});
