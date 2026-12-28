/**
 * Every alert topic a person can follow, and what it's called on each channel: email (convex/lib/alertKinds.ts, also
 * the `kind` in emailed links), browser notifications (one table a topic, or followPushAlerts shared by three) and Telegram (convex/lib/telegramKinds.ts).
 *
 * Each channel grew its own list, so one topic went by two ids (a USCIS receipt is "uscis" in email and its links,
 * "receipt" in Telegram) and nothing said which channels a topic lacks. alertTopics.test.ts fails a kind any channel
 * gains or loses that this list doesn't name: a new topic starts here, and a channel it skips is a `null` someone chose.
 * Telegram's kinds are read from here (convex/lib/telegramKinds.ts), so a topic given a Telegram id becomes a kind
 * the schema stores and every switch over the kinds must handle, or the typecheck fails.
 */
import type { AlertKind } from "./alertKinds";

/** The browser-notification table each topic keeps its follows in. */
export type PushTable =
  | "caseStatusPushAlerts"
  | "bulletinPushAlerts"
  | "uscisPushAlerts"
  | "blockPushAlerts"
  | "queuePushAlerts"
  | "employerPushAlerts"
  | "followPushAlerts";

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
  // DOL's queue reaching a filing month (convex/queuePushAlerts.ts), and DOL moving one employer's cases as a group
  // (convex/employerPushAlerts.ts).
  queue: { email: "queue", push: "queuePushAlerts", telegram: "queue" },
  employer: { email: "employer", push: "employerPushAlerts", telegram: "employer" },
  // USCIS reaching a form's filing month, for someone with no receipt number (convex/monthAlerts.ts), by email or in
  // Telegram (behind TELEGRAM_MONTH_OPEN). Its browser follow, and the next two topics', share one table
  // (convex/followPushAlerts.ts, behind FOLLOW_PUSH_ON).
  month: { email: "month", push: "followPushAlerts", telegram: "month" },
  // USCIS posting a new processing time for a form or a field office (convex/postedAlerts.ts). No chat follow yet: it
  // would need a kind of its own first.
  posted: { email: "posted", push: "followPushAlerts", telegram: null },
  // A policy change of a followed kind (convex/policyAlerts.ts). No chat follow yet, for the same reason.
  policy: { email: "policy", push: "followPushAlerts", telegram: null },
  // A PERM that may follow a watched wage request (convex/lib/pipelineMatch.ts) rides on the wage request's own follow
  // on every channel: the email's case alert, the browser's case notification and the chat's case follow, so it has no
  // table or kind of its own (RIDES_ON_CASE).
  match: { email: "match", push: "caseStatusPushAlerts", telegram: "case" },
} as const satisfies Record<string, AlertTopic>;

/** The topics told through another topic's follow rather than one of their own. */
export const RIDES_ON_CASE: readonly AlertTopicId[] = ["match"];

export type AlertTopicId = keyof typeof ALERT_TOPICS;

/** Every topic's Telegram id: Telegram's kinds (convex/lib/telegramKinds.ts). */
export type TopicTelegramKind = NonNullable<(typeof ALERT_TOPICS)[AlertTopicId]["telegram"]>;

/** The topics a channel doesn't carry yet, for the admin page and the gaps list. */
export function topicsWithout(channel: "push" | "telegram"): AlertTopicId[] {
  return (Object.keys(ALERT_TOPICS) as AlertTopicId[]).filter((t) => ALERT_TOPICS[t][channel] === null);
}
