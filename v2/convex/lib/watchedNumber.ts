/**
 * The one DOL number a saved case watches: its DOL case number, or, on a case without one, the LCA of an H-1B and the
 * labor certification of an H-2A, H-2B or CW-1. The case's live status (convex/appCaseWatch.ts) is always this
 * number's, so whatever reads the status names the number through here.
 */
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";

/** The fields the watch reads, in the order it prefers them. */
export const WATCHED_FIELDS = ["caseNumber", "lcaCaseNumber", "h2CaseNumber"] as const;
export type WatchedField = (typeof WATCHED_FIELDS)[number];

/** The normalised number, or null when none of the case's is DOL's. */
export function watchedNumberOf(c: Partial<Record<WatchedField, unknown>>): string | null {
  for (const field of WATCHED_FIELDS) {
    const value = c[field];
    const parsed = typeof value === "string" ? normaliseFlagCaseNumber(value) : null;
    if (parsed) return parsed.caseNumber;
  }
  return null;
}
