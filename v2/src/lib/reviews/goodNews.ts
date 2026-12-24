import { isReceiptApproval } from "@convex/lib/receiptApproval";
import { daysBetween } from "@convex/lib/time";
import { isApproval } from "@/lib/caseStatusVocabulary";
import { MILESTONE_RECENT_DAYS } from "@/lib/greenCard/milestone";
import { localDay } from "@/lib/readerToday";

/** Fired on the window when the person has just seen good news: they closed a milestone card, or opened an approval. */
export const GOOD_NEWS_EVENT = "pt-good-news-seen";

export function goodNewsSeen(): void {
  window.dispatchEvent(new Event(GOOD_NEWS_EVENT));
}

/** The status a change notice names: "... moved from ANALYST REVIEW to CERTIFIED." or "USCIS now shows “Case Was Approved” for ...". */
function statusIn(message: string): string | null {
  return /now shows “([^”]+)”/.exec(message)?.[1] ?? /moved from .+ to ([^.]+)\.$/.exec(message)?.[1] ?? null;
}

/**
 * Whether a notice tells the person an agency certified or approved their case, in the last few weeks. Never an
 * approval taken back or a request turned down.
 */
export function isGoodNews(n: { type: string; message: string; createdAt: number }, now: number): boolean {
  if (n.type !== "status_change") return false;
  if (daysBetween(localDay(new Date(n.createdAt)), localDay(new Date(now))) > MILESTONE_RECENT_DAYS) return false;
  const status = statusIn(n.message);
  if (!status || /revo[ck]|reject|den(y|ied|ial)|not approved|terminat/i.test(status)) return false;
  return isApproval(status) || isReceiptApproval(status);
}
