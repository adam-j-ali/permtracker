/**
 * What any watch on a DOL case does with DOL's current word on it, said once for every channel: the email alert
 * (convex/caseAlerts.ts), the browser notification (convex/casePushAlertsSweep.ts) and the Telegram message
 * (convex/telegramSend.ts). Before this each channel kept its own rule, and only the email followed the owner's
 * Oct 7 2026 decision: a decided case is watched for a year after its decision, because a final status still moves
 * (an appeal, a reconsideration, a withdrawn case certified after all), and a certification running out on its own
 * clock is recorded without telling anyone.
 */
import { MS_PER_HOUR } from "./time";

/** How long a decided case stays watched. A year with nothing moved ends the watch. */
export const WATCH_AFTER_DECISION_MS = 365 * 24 * MS_PER_HOUR;

/**
 * A certification running out on its own clock: CERTIFIED to CERTIFIED - EXPIRED, 180 days on, whether or not the
 * I-140 was filed. Not DOL acting on the case, and a message saying "expired" would alarm someone whose petition went
 * in months ago, so it is recorded without one.
 */
export function isLapse(from: string, to: string): boolean {
  return to.toUpperCase() === `${from.toUpperCase()} - EXPIRED`;
}

/**
 * - "seed": the first status seen; taken silently (and, when final, its year starts).
 * - "same": nothing moved.
 * - "decide": nothing moved, and the case is decided with no year started yet (first seen decided, or older rows).
 * - "retire": nothing moved in the year since the decision; the watch ends, quietly.
 * - "lapse": a certification ran out on its own clock; recorded, never told.
 * - "tell": a move worth telling.
 */
export type CaseWatchStep = "seed" | "same" | "decide" | "retire" | "lapse" | "tell";

export function caseWatchStep(
  row: { lastSeenStatus?: string; decidedAt?: number },
  current: { status: string; isFinal: boolean },
  now: number,
): CaseWatchStep {
  if (row.lastSeenStatus === undefined) return "seed";
  if (row.lastSeenStatus === current.status) {
    if (!current.isFinal) return "same";
    if (row.decidedAt === undefined) return "decide";
    return now - row.decidedAt > WATCH_AFTER_DECISION_MS ? "retire" : "same";
  }
  if (isLapse(row.lastSeenStatus, current.status)) return "lapse";
  return "tell";
}
