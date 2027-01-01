/**
 * What every change the assistant makes shares: the plan and the answer it's prepared as, the case read before and
 * after it, and the words for a case that can't be read or found (caseActions.ts, reachActions.ts).
 */

import { shownWorker, whoseCasePhrase, type WhoseParts } from '@convex/lib/caseLabel';
import { upperFirst } from '@convex/lib/format';
import { fetchQuery } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import type { Doc, Id } from '@convex/_generated/dataModel';
import { captureError } from '@/lib/sentry';
import type { PermissionLevel } from './tool-permissions';

export type CaseDoc = Doc<'cases'>;
export type Args = Record<string, unknown>;

/** A request the model should answer itself: nothing was changed. */
export interface Answer {
  kind: 'answer';
  response: Record<string, unknown>;
}

/** One line of a change. A field's old and new values travel apart, so the card can draw them apart; anything else is a sentence. */
export type ChangeLine = string | { label: string; was: string | null; now: string | null };

/** A change line in words: "Job order start: Dec 1, 2026 (none before)", "Wage: $90,000 to $95,000", "Job order end: cleared (was Dec 30, 2026)". */
export function changeText(c: ChangeLine): string {
  if (typeof c === 'string') return c;
  if (c.now === null) return `${c.label}: cleared (was ${c.was})`;
  return c.was === null ? `${c.label}: ${c.now} (none before)` : `${c.label}: ${c.was} to ${c.now}`;
}

/** A change ready to run, or to show as a card first. */
export interface Plan {
  kind: 'plan';
  toolName: string;
  args: Args;
  /** One line: what the card does. */
  description: string;
  /** A line per field or item that changes, in plain words. */
  changes: ChangeLine[];
  warning?: string;
  permissionType?: PermissionLevel;
  /** Single-case plans: the case and its updatedAt when the plan was made. */
  caseId?: string;
  caseUpdatedAt?: number;
}

export type Prepared = Answer | Plan;

export interface ActionOutcome {
  ok: boolean;
  /** What the model and the card see. */
  result: Record<string, unknown>;
  /** One line for the confirmation record. */
  summary: string;
}

/**
 * "Acme for J.D. (Engineer)", each part only when the case has it. With no employer it goes by its own name or whose it
 * is, "your spouse's case", and by "a case" when nothing says. `opens` is for the start of a sentence.
 */
export function caseLabel(c: { employerName?: string; beneficiaryIdentifier?: string; positionTitle?: string } & WhoseParts, opens = false): string {
  const employer = c.employerName?.trim();
  const whose = employer ? null : whoseCasePhrase(c);
  const name = employer || (opens ? upperFirst(whose ?? 'a case') : (whose ?? 'a case'));
  const who = c.beneficiaryIdentifier && !whose ? ` for ${shownWorker(c.beneficiaryIdentifier)}` : '';
  const job = c.positionTitle?.trim() ? ` (${c.positionTitle})` : '';
  return `${name}${who}${job}`;
}

// =============================================================================
// Shared reads
// =============================================================================

export const CONVEX_ID = /^[a-z0-9]{20,40}$/;

export function badId(label: string): Answer {
  return {
    kind: 'answer',
    response: {
      error: `That ${label} id isn't one this app uses.`,
      suggestion: 'Find the case with queryCases and use its _id.',
    },
  };
}

/**
 * The case, or null when it isn't there (deleted, or another account's). A read that fails throws: a network blip
 * isn't a fact about the case, so callers say it couldn't be read rather than that it's gone or wasn't changed.
 */
export async function readCase(caseId: string, token: string): Promise<CaseDoc | null> {
  return (await fetchQuery(api.cases.get, { id: caseId as Id<'cases'> }, { token })) as CaseDoc | null;
}

/** A read an answer can do without (a label, a hint): null on a failure, which is recorded like the others. */
export const orNull =
  (operation: string) =>
  (error: unknown): null => {
    captureError(error, { operation: `ai.caseActions.${operation}` });
    return null;
  };

/** A read that failed, told apart from a case that isn't there. */
export const UNREADABLE = Symbol('unreadable');
export type Unreadable = typeof UNREADABLE;

/** The case, null when it isn't there, or UNREADABLE when the read failed (recorded). */
export async function readCaseOrUnreadable(caseId: string, token: string): Promise<CaseDoc | null | Unreadable> {
  try {
    return await readCase(caseId, token);
  } catch (error) {
    captureError(error, { operation: 'ai.caseActions.readCase' });
    return UNREADABLE;
  }
}

export function unreadable(): Answer {
  return {
    kind: 'answer',
    response: {
      error: "The case couldn't be read just now, so nothing was changed.",
      suggestion: 'Try again in a moment.',
    },
  };
}

/** After a change that ran: the case couldn't be read back to confirm it. */
export const NOT_CONFIRMED = "but the case couldn't be read back to confirm it. Open it to check.";

export function notFound(): Answer {
  return {
    kind: 'answer',
    response: {
      error: "That case wasn't found. It may have been deleted, or the id is from another account.",
      suggestion: 'Search again with queryCases.',
    },
  };
}

export function outcome(ok: boolean, message: string, extra: Record<string, unknown> = {}): ActionOutcome {
  return { ok, result: { success: ok, message, ...extra }, summary: message };
}
