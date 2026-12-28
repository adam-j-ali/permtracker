"use client";

import { EMPLOYER_CHANNELS_ON, FOLLOW_PUSH_ON, QUEUE_CHANNELS_ON } from "@/lib/alertChannels";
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

/** The other follows' browser notifications (convex/followPushAlerts.ts): a filing month, a posted time, policy kinds. */
const FOLLOW_WORDS = {
  month: {
    explanation: "One notification when the month you picked above is reached, and nothing after it.",
    onMessage: "This browser will be notified once, when that month is reached.",
  },
  posted: {
    explanation: "One notification, at most one a day, when USCIS posts a new time for what you picked above.",
    onMessage: "This browser will be notified when USCIS posts a new time.",
  },
  policy: {
    explanation: "One notification, at most one a day, when there are changes in the kinds you picked above.",
    onMessage: "This browser will be notified of new changes.",
  },
} as const;

export function FollowPushAlert({
  topic,
  fields,
  className,
}: {
  topic: keyof typeof FOLLOW_WORDS;
  /** What the form above has picked: the server checks it and says what's missing. */
  fields: Record<string, string>;
  className?: string;
}) {
  if (!FOLLOW_PUSH_ON) return null;
  return (
    <BrowserPushAlert
      subscribePath={`/${topic}-alert/push`}
      stopPath={`/${topic}-alert/push/stop`}
      fields={fields}
      summary="Or a browser notification"
      explanation={`${ADDRESS} ${FOLLOW_WORDS[topic].explanation} ${WAY_OUT}`}
      onMessage={FOLLOW_WORDS[topic].onMessage}
      className={className}
    />
  );
}
