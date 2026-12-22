/**
 * What DOL's queue reaching someone's month says, said once for every channel: the email's subject and the opening of
 * its text part (convex/queueAlerts.ts), the browser notification (convex/alertPushSend.ts) and the Telegram message
 * (convex/lib/telegramWords.ts). Each names the queue, DOL's month and the month the person filed, whose figure it is,
 * and that it isn't a decision on their case.
 */
import { SITE_URL } from "./links";
import { type DolQueue, queueLabel, wageQueue } from "./mailKinds";
import type { PushMessage } from "./uscisPushWords";
import { formatAsOf, formatMonth, monthsMoved } from "../../src/lib/dolFormat";

/** Where every queue alert points: the figures, and the line month by month. */
export const QUEUE_PAGE_URL = `${SITE_URL}/perm-queue#wait`;

/** Whose month it is: DOL's processing-times page, or our daily check of DOL's case status (since Oct 31 2026). */
export type QueueSource = "dol" | "check";

export interface QueueReached {
  queue: DolQueue;
  /** DOL's month, "YYYY-MM". */
  frontier: string;
  /** The month the person filed, "YYYY-MM". */
  filingMonth: string;
}

const month = (m: string) => formatMonth(m) ?? m;

/** The one line every inbox and lock screen shows. Never DOL's raw "2025-09". */
export function queueReachedSubject(queue: DolQueue, frontierLabel: string): string {
  const program = wageQueue(queue)?.program;
  const visa = program && program !== "PERM" ? `${program} ` : "";
  return queue === "perm"
    ? `DOL has reached ${frontierLabel} in the PERM queue`
    : `DOL has reached ${frontierLabel} in the ${visa}prevailing-wage queue`;
}

/**
 * The opening every long form says: the queue and its month, the month asked about, whose figure it is, and what it
 * means. "Adjudicating cases filed then" is false once DOL has run past the month, so that case says so.
 */
export function queueReachedLines(a: QueueReached & { asOf: string; source: QueueSource }): string[] {
  const frontierLabel = month(a.frontier);
  const filingLabel = month(a.filingMonth);
  const asOfLabel = formatAsOf(a.asOf) ?? a.asOf;
  const monthsPast = Math.max(0, monthsMoved(a.filingMonth, a.frontier) ?? 0);
  const where =
    monthsPast > 0
      ? `DOL has worked past ${filingLabel} and is now on ${frontierLabel}.`
      : a.queue === "perm"
        ? `DOL is now adjudicating cases filed in ${filingLabel}.`
        : `DOL is now working prevailing-wage requests submitted in ${filingLabel}.`;
  return [
    `The Department of Labor's ${queueLabel(a.queue)} has reached ${frontierLabel}.`,
    `You asked to be told when it reached ${filingLabel}.`,
    "",
    ...(a.source === "check"
      ? [
          `This is from our daily check of DOL's case status, ${asOfLabel}. DOL's own processing-times page stopped printing a filing month on October 31, 2026.`,
          `The line, month by month: ${SITE_URL}/perm-queue`,
        ]
      : [`This is DOL's own published figure, as of ${asOfLabel}, from https://flag.dol.gov/processingtimes`]),
    "",
    `${where} It isn't a decision on your case and it isn't a prediction of one.`,
  ];
}

export function queuePush(a: QueueReached): PushMessage {
  return {
    title: queueReachedSubject(a.queue, month(a.frontier)),
    body: `You asked to be told when it reached ${month(a.filingMonth)}. It isn't a decision on your case. Tap for the line, month by month.`,
    tag: `queue-${a.queue}-${a.filingMonth}`,
    url: QUEUE_PAGE_URL,
  };
}
