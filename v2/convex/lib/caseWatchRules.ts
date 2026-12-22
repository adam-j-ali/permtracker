/**
 * What any watch on a DOL case does with DOL's current word on it, said once for every channel: the email alert
 * (convex/caseAlerts.ts), the browser notification (convex/casePushAlertsSweep.ts) and the Telegram message
 * (convex/telegramSend.ts). A certification running out on its own clock is recorded without telling anyone, on every
 * channel. How long a decided case stays watched is each channel's own promise in the Privacy Policy (CASE_LIFETIME):
 * the email alert a year after the decision (the owner's Oct 7 2026 rule, because a final status still moves), a
 * browser notification and a Telegram message until the decision.
 *
 * One exception on the channels that stop at the decision: a PERM job's wage request DOL has issued
 * (`keepsLookingForPerm`). Its decision is told like any other, and then its follow stays open, telling no status, so
 * the match sweep can tell it about a PERM case that may follow the wage (convex/lib/pipelineMatch.ts); that sweep
 * ends it once the wage determination expires (`matchWindowOpen`). The Privacy Policy says so for both channels.
 */
import { MS_PER_HOUR } from "./time";
import { isPermWageRequest } from "./alertNextSteps";
import { needsLaborCertification } from "./perm/greenCard";
import { isProgramApproval, normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";
import { MATCH_CHANNELS_ON } from "../../src/lib/alertChannels";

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
 * A PERM job's wage request whose status is a wage DOL issued: the step before the PERM, which may follow it. Only
 * while MATCH_CHANNELS_ON (src/lib/alertChannels.ts): off, it ends at the decision like any case.
 */
export function keepsLookingForPerm(caseNumber: string | undefined, status: string | undefined): boolean {
  return MATCH_CHANNELS_ON && caseNumber !== undefined && status !== undefined && isPermWageRequest(caseNumber) && isProgramApproval("pwd", status);
}

/**
 * Whether a status just told ends the follow: a decision on a channel that stops there, except a wage request DOL
 * issued, which goes on looking for its PERM.
 */
export function decisionEnds(lifetime: CaseLifetime, caseNumber: string, status: string, isFinal: boolean): boolean {
  return isFinal && lifetime === "decision" && !keepsLookingForPerm(caseNumber, status);
}

/**
 * - "seed": the first status seen; taken silently (and, when final on a "year" channel, its year starts).
 * - "same": nothing moved.
 * - "decide": nothing moved, and the case is decided with no year started yet (first seen decided, or older rows).
 * - "retire": the watch ends, quietly. On a "year" channel, a year since the decision with nothing moved. On a
 *   "decision" channel, a decided case with nothing to tell: one first seen decided (a follow made after DOL decided
 *   it), or one whose decision was told or left open by a year-long watch.
 * - "lapse": a certification ran out on its own clock; recorded, never told.
 * - "tell": a move worth telling.
 * - "match": on a "decision" channel, a wage request DOL issued. Its status alerts are over; the match sweep has it.
 */
export type CaseWatchStep = "seed" | "same" | "decide" | "retire" | "lapse" | "tell" | "match";

export function caseWatchStep(
  row: { caseNumber?: string; lastSeenStatus?: string; decidedAt?: number },
  current: { status: string; isFinal: boolean },
  now: number,
  lifetime: CaseLifetime = "year",
): CaseWatchStep {
  const untilDecision = lifetime === "decision";
  if (row.lastSeenStatus === undefined) {
    // Nothing to tell about a case already decided, unless it's an issued wage the match sweep takes on.
    return untilDecision && current.isFinal && !keepsLookingForPerm(row.caseNumber, current.status) ? "retire" : "seed";
  }
  if (untilDecision && keepsLookingForPerm(row.caseNumber, row.lastSeenStatus)) return "match";
  if (row.lastSeenStatus === current.status) {
    if (!current.isFinal) return "same";
    if (untilDecision) return "retire";
    if (row.decidedAt === undefined) return "decide";
    return now - row.decidedAt > WATCH_AFTER_DECISION_MS ? "retire" : "same";
  }
  if (isLapse(row.lastSeenStatus, current.status)) return "lapse";
  return "tell";
}

/**
 * Whether a saved case's number is one DOL's record answers for: a DOL case number on a case that has a DOL step. A
 * case whose category needs no labor certification (a national interest waiver, EB-1) has none, so a PERM or wage
 * request number left on it is someone else's step or an old one, and its moves aren't this case's news. A number from
 * another program (an H-1B's LCA) is watched whatever the category.
 */
export function watchesDol(c: { caseNumber?: string | null; caseBasis?: unknown; ebCategory?: unknown }): boolean {
  const parsed = c.caseNumber ? normaliseFlagCaseNumber(c.caseNumber) : null;
  if (!parsed) return false;
  return (parsed.program !== "perm" && parsed.program !== "pwd") || needsLaborCertification(c as Parameters<typeof needsLaborCertification>[0]);
}
