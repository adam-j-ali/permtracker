"use node";

/**
 * The one way a USCIS browser notification leaves (convex/alertPushSend.ts): the keys checked once a run, the
 * subscription held to the browsers' own push services, one send, and its answer sorted into what the caller's
 * table does next. Node only, because `web-push` is; a Node file may export helpers beside its actions.
 *
 * - "sent": the push service took it.
 * - "gone": the browser or its push service ended the subscription (404 or 410), or the stored subscription no
 *   longer passes the host check. Close the row; trying again can't help.
 * - "failed": anything else, usually a moment's outage. Put the claim back and count the failure.
 */
import * as webpush from "web-push";

import { internal } from "../_generated/api";
import type { ActionCtx } from "../_generated/server";
import { parseSubscription } from "../casePushAlerts";
import { recordError } from "./errorRecording";
import type { PushMessage } from "./uscisPushWords";

/** A day: a notification about a status still matters tomorrow, and not much past it. */
const TTL_SECONDS = 24 * 60 * 60;

export type PushOutcome = { outcome: "sent" } | { outcome: "gone" } | { outcome: "failed"; error: unknown };

/** True once the deployment's VAPID keys are set; without them nothing can go, and the owner hears once a day. */
export async function pushKeysReady(ctx: ActionCtx, where: string): Promise<boolean> {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (pub && priv) {
    webpush.setVapidDetails("mailto:support@permtracker.app", pub, priv);
    return true;
  }
  if (await ctx.runMutation(internal.systemErrors.claimDailyAlarm, { key: "push.vapidMissing" })) {
    await recordError(ctx, "action", where, new Error("VAPID keys are not set, so no browser notification goes out"));
  }
  return false;
}

export async function sendPush(subscription: string, message: PushMessage): Promise<PushOutcome> {
  const sub = parseSubscription(subscription);
  if (!sub) return { outcome: "gone" };
  try {
    await webpush.sendNotification(sub, JSON.stringify(message), { TTL: TTL_SECONDS });
    return { outcome: "sent" };
  } catch (e: unknown) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) return { outcome: "gone" };
    return { outcome: "failed", error: e };
  }
}
