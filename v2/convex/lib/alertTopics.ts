/**
 * Every alert topic a person can follow, and what it's called on each channel: email (convex/lib/alertKinds.ts, also
 * the `kind` in emailed links), browser notifications (one table a topic) and Telegram (convex/lib/telegramKinds.ts).
 *
 * Each channel grew its own list, so one topic went by two ids (a USCIS receipt is "uscis" in email and its links,
 * "receipt" in Telegram) and nothing said which channels a topic lacks. alertTopics.test.ts fails a kind any channel
 * gains or loses that this list doesn't name: a new topic starts here, and a channel it skips is a `null` someone chose.
 * Telegram's kinds are read from here (convex/lib/telegramKinds.ts), so a topic given a Telegram id becomes a kind
 * the schema stores and every switch over the kinds must handle, or the typecheck fails.
 */
import type { AlertKind } from "./alertKinds";

/** The browser-notification table each topic keeps its follows in. */
export type PushTable = "caseStatusPushAlerts" | "bulletinPushAlerts" | "uscisPushAlerts" | "blockPushAlerts";

export interface AlertTopic {
  /** The email alert's kind, and the `kind` in its emailed links. */
  email: AlertKind;
  /** Its browser-notification table, or null where the topic has none yet. */
  push: PushTable | null;
  /** Its Telegram kind (TELEGRAM_KINDS is read from these), or null where the topic has none yet. */
  telegram: string | null;
}

export const ALERT_TOPICS = {
  case: { email: "case", push: "caseStatusPushAlerts", telegram: "case" },
  receipt: { email: "uscis", push: "uscisPushAlerts", telegram: "receipt" },
  block: { email: "block", push: "blockPushAlerts", telegram: "block" },
  bulletin: { email: "bulletin", push: "bulletinPushAlerts", telegram: "bulletin" },
  // Email only so far: DOL's PERM line moving, an employer's new filings, and a PERM that may follow a watched wage
  // request (convex/pipelineMatches.ts).
  queue: { email: "queue", push: null, telegram: null },
  employer: { email: "employer", push: null, telegram: null },
  match: { email: "match", push: null, telegram: null },
} as const satisfies Record<string, AlertTopic>;

export type AlertTopicId = keyof typeof ALERT_TOPICS;

/** Every topic's Telegram id: Telegram's kinds (convex/lib/telegramKinds.ts). */
export type TopicTelegramKind = NonNullable<(typeof ALERT_TOPICS)[AlertTopicId]["telegram"]>;

/** The topics a channel doesn't carry yet, for the admin page and the gaps list. */
export function topicsWithout(channel: "push" | "telegram"): AlertTopicId[] {
  return (Object.keys(ALERT_TOPICS) as AlertTopicId[]).filter((t) => ALERT_TOPICS[t][channel] === null);
}
