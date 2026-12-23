/**
 * The key to the last review sent from this browser, so its words can be changed later (convex/siteReviews.ts
 * editWords). Only the review's id and its token are kept, never the words: they're read from the server each time.
 * Every read and write is guarded: in a private window the key just lasts the visit.
 */

const KEY = "pt.sentReview";

export interface SentReview {
  reviewId: string;
  editToken: string;
}

export function keepSentReview(sent: SentReview): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ reviewId: sent.reviewId, editToken: sent.editToken }));
  } catch {
    // Storage refused: the thanks screen can still change the words, a later visit can't.
  }
}

export function sentReview(): SentReview | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { reviewId?: unknown; editToken?: unknown };
    if (typeof kept.reviewId === "string" && typeof kept.editToken === "string") return { reviewId: kept.reviewId, editToken: kept.editToken };
    window.localStorage.removeItem(KEY);
  } catch {
    // Unreadable or refused: treat it as none.
  }
  return null;
}

export function forgetSentReview(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}
