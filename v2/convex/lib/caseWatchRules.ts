/**
 * What any watch on a DOL case does with DOL's current word on it, said once for every channel: the email alert
 * (convex/caseAlerts.ts), the browser notification (convex/casePushAlertsSweep.ts) and the Telegram message
 * (convex/telegramSend.ts). A certification running out on its own clock is recorded without telling anyone, on every
 * channel. How long a decided case stays watched is each channel's own promise in the Privacy Policy (CASE_LIFETIME):
 * the email alert a year after the decision (the owner's Oct 7 2026 rule, because a final status still moves), a
 * browser notification and a Telegram message until the decision.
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
 * How long a channel watches a case after DOL decides it: "year", then quietly ended; or "decision", ended once the
 * decision is told. Each is what the Privacy Policy says for that channel (caseWatchRules.test.ts reads the policy
 * page and fails when the two disagree). Changing one is a policy change, the owner's call.
 */
export type CaseLifetime = "year" | "decision";
// Typed wide on purpose: each reader compares against both values, so a change here needs no change there.
export const CASE_LIFETIME: Readonly<Record<"email" | "push" | "telegram", CaseLifetime>> = {
  email: "year",
  push: "decision",
  telegram: "decision",
};

/**
 * - "seed": the first status seen; taken silently (and, when final on a "year" channel, its year starts).
 * - "same": nothing moved.
 * - "decide": nothing moved, and the case is decided with no year started yet (first seen decided, or older rows).
 * - "retire": nothing moved in the year since the decision; the watch ends, quietly. On a "decision" channel, a row a
 *   year-long watch left open after its decision (Dec 7 2026, a few hours) ends the same way.
 * - "lapse": a certification ran out on its own clock; recorded, never told.
 * - "tell": a move worth telling.
 */
export type CaseWatchStep = "seed" | "same" | "decide" | "retire" | "lapse" | "tell";

export function caseWatchStep(
  row: { lastSeenStatus?: string; decidedAt?: number },
  current: { status: string; isFinal: boolean },
  now: number,
  lifetime: CaseLifetime = "year",
): CaseWatchStep {
  if (row.lastSeenStatus === undefined) return "seed";
  if (row.lastSeenStatus === current.status) {
    if (!current.isFinal) return "same";
    if (lifetime === "decision") return row.decidedAt === undefined ? "same" : "retire";
    if (row.decidedAt === undefined) return "decide";
    return now - row.decidedAt > WATCH_AFTER_DECISION_MS ? "retire" : "same";
  }
  if (isLapse(row.lastSeenStatus, current.status)) return "lapse";
  return "tell";
}
