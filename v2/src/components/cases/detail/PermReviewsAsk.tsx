import { PERM_REVIEW_FIELDS } from "@convex/lib/countedFacts";
import { SavedFactAsk } from "./SavedFactAsk";

/**
 * The one question before a PERM's audit answer, reconsideration and appeal days count in the public figures
 * (convex/lib/countedFacts.ts), put on a case that holds one of them. Nothing for an account whose cases don't count, one
 * that agreed when it signed up, or one that already answered: the query behind the question decides that.
 */
export function PermReviewsAsk({ caseData, className }: { caseData: { isSample?: boolean; derivative?: boolean } & Partial<Record<(typeof PERM_REVIEW_FIELDS)[number], unknown>>; className?: string }) {
  if (caseData.isSample || caseData.derivative || !PERM_REVIEW_FIELDS.some((f) => caseData[f])) return null;
  return <SavedFactAsk uses={["permReviews"]} className={className} />;
}
