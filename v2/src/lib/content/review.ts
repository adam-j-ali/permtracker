/**
 * An attorney's review of an article, as its front matter states it:
 * `reviewed: "YYYY-MM-DD"` and `reviewedText`, the fingerprint of the words
 * that were read (`node scripts/review_stamp.mjs <type> <slug>`).
 *
 * The claim holds only for the words that were read. It drops, line and
 * structured data together, once `updated` is later than the review day or the
 * words no longer match: `updated` is typed by hand and an edit often leaves it
 * alone, so it can't be the only guard. Dropping the line, and not failing the
 * build, leaves no way to clear an error by moving the review's date.
 *
 * No path aliases here: the stamp script runs this file under Node.
 */
import { createHash } from "node:crypto";

export function reviewFingerprint(title: string, description: string, body: string): string {
  return createHash("sha256").update([title, description, body.trim()].join("\n")).digest("hex").slice(0, 16);
}

export interface ReviewFacts {
  reviewed: unknown;
  reviewedText: unknown;
  /** The article's `updated` day, else its publish day. */
  changed: string;
  fingerprint: string;
}

/** The review day while it still holds, else undefined. */
export function standingReview({ reviewed, reviewedText, changed, fingerprint }: ReviewFacts): string | undefined {
  if (typeof reviewed !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(reviewed)) return undefined;
  return changed <= reviewed && reviewedText === fingerprint ? reviewed : undefined;
}
