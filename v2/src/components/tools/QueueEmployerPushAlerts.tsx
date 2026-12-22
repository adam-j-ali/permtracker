"use client";

import { EMPLOYER_CHANNELS_ON, QUEUE_CHANNELS_ON } from "@/lib/alertChannels";
import { BrowserPushAlert } from "./BrowserPushAlert";
import type { DolQueue } from "@convex/lib/mailKinds";

/**
 * A browser notification when DOL's queue reaches the month someone filed (convex/queuePushAlerts.ts), or when DOL
 * moves one employer's cases as a group (convex/employerPushAlerts.ts), folded under the email form. Nothing renders
 * while its switch is off.
 */

const ADDRESS = "No email and no account. The browser gives this site an address for the browser alone.";
const WAY_OUT = "Turn it off here or in the browser's settings.";

export function QueuePushAlert({
  queue,
  filingMonth,
  className,
}: {
  queue: DolQueue;
  /** "YYYY-MM", or "" before a month is picked: the server then asks for one. */
  filingMonth: string;
  className?: string;
}) {
  if (!QUEUE_CHANNELS_ON) return null;
  return (
    <BrowserPushAlert
      subscribePath="/queue-alert/push"
      stopPath="/queue-alert/push/stop"
      fields={{ queue, filingMonth }}
      summary="Or a browser notification"
      explanation={`${ADDRESS} One notification when DOL's queue reaches the month you picked above, and nothing after it. ${WAY_OUT}`}
      onMessage="This browser will be notified once, when DOL's queue reaches that month."
      className={className}
    />
  );
}

export function EmployerPushAlert({ slug, className }: { slug: string; className?: string }) {
  if (!EMPLOYER_CHANNELS_ON) return null;
  return (
    <BrowserPushAlert
      subscribePath="/employer-alert/push"
      stopPath="/employer-alert/push/stop"
      fields={{ slug }}
      summary="Or a browser notification"
      explanation={`${ADDRESS} One notification on a day DOL moves this employer's cases as a group: five or more put on hold or taken off it, or a large batch decided. ${WAY_OUT}`}
      onMessage="This browser will be notified on a day DOL moves this employer's cases as a group."
      className={className}
    />
  );
}
