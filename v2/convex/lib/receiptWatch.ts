/**
 * Are the followed receipts still being checked? Pure rules for the outside watch (convex/serverWatch.ts).
 *
 * WHAT IT MEASURES. The checker's job can run on time, exit clean and post nothing, and a post can carry a receipt or
 * two while the rest wait, so neither the job's exit nor the time of the last post says the receipts are fresh. What
 * says it is each receipt's own last check: the alarm is on while half of them or more were last checked over
 * RECEIPTS_STALE_MS ago. The site says every hour, so that's a round missed and half of the next.
 */
import { formatInt } from "./format";
import { MS_PER_MINUTE } from "./time";

export const RECEIPTS_STALE_MINUTES = 90;
export const RECEIPTS_STALE_MS = RECEIPTS_STALE_MINUTES * MS_PER_MINUTE;
/** The follows read each time, the oldest first: every round checks them all, so this many stand for the rest. */
export const RECEIPTS_LOOKED = 100;
/** How this alarm's reason starts, which is how its kind is told (serverWatch.ts routeOfReason). */
export const RECEIPTS_QUIET = "the followed USCIS receipts";

/**
 * Why the receipts need a look and since when, or null while they're fresh or nobody follows one. `lastChecks`: when
 * each was last checked, or, never checked, when it was first followed.
 */
export function judgeReceipts(lastChecks: readonly number[], now: number): { reason: string; since: number } | null {
  if (lastChecks.length === 0) return null;
  const newestFirst = [...lastChecks].sort((a, b) => b - a);
  // Half or more are at least this old.
  const since = newestFirst[newestFirst.length >> 1]!;
  if (now - since <= RECEIPTS_STALE_MS) return null;
  return { reason: `${RECEIPTS_QUIET} haven't been updated for ${formatInt(Math.round((now - since) / MS_PER_MINUTE))} minutes (they're checked every hour)`, since };
}
