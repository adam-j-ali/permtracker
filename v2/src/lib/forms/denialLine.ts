import { BALCA_DECIDED, type DenialReviewInput, type DolReviewInput } from "@convex/lib/perm/calculators/denialReview";
import { longDate } from "@convex/lib/months";
import { denialReviewDeadline, denialStanding, DENIAL_REVIEW_DAYS } from "@/lib/perm";
import { daysBetween } from "@/lib/time";

import type { CaseSide } from "./caseSide";

interface DenialWords {
  /** What can still be asked for, by its last day. */
  due: (kind: "review" | "balca", day: string, when: string) => string;
  late: (kind: "review" | "balca", day: string, when: string) => string;
  reconsidering: string;
  requestBalca: string;
  over: string;
}

const DENIAL_WORDS: Record<CaseSide, DenialWords> = {
  firm: {
    due: (kind, day, when) => (kind === "review" ? `Reconsideration or BALCA review is due ${day}, ${when}. Ask in FLAG, for only one of the two.` : `BALCA review is due ${day}, ${when}. Ask in FLAG.`),
    late: (kind, day, when) => `${kind === "review" ? "Reconsideration or BALCA review" : "BALCA review"} was due ${day}, ${when}. With no request in time the denial is final, and a new application may be filed.`,
    reconsidering: `Waiting on the Certifying Officer. If reconsideration upholds the denial, BALCA review is due ${DENIAL_REVIEW_DAYS} days from that notice.`,
    requestBalca: `DOL kept the denial. Add the date on the notice: BALCA review is due ${DENIAL_REVIEW_DAYS} days after that date.`,
    over: "The appeals board's decision is the last step at DOL, and the denial stands.",
  },
  own: {
    due: (kind, day, when) =>
      kind === "review"
        ? `Your employer has until ${day}, ${when}, to ask DOL to look again or to ask BALCA, DOL's board of appeals. Only one of the two can be asked.`
        : `Your employer has until ${day}, ${when}, to ask BALCA, DOL's board of appeals, to review the denial.`,
    late: (_kind, day, when) => `The last day to ask for a review was ${day}, ${when}. If nobody asked in time, the denial is final and your employer can file a new PERM.`,
    reconsidering: `DOL is looking at the denial again. If DOL keeps the denial, your employer has ${DENIAL_REVIEW_DAYS} days from that letter to ask BALCA, DOL's board of appeals.`,
    requestBalca: `DOL kept the denial. Add the date on the letter: your employer has ${DENIAL_REVIEW_DAYS} days from that date to ask BALCA, DOL's board of appeals.`,
    over: "BALCA's decision is the last step at DOL, and the denial stands.",
  },
};

/** "in 12 days", "today", "3 days ago", on DOL's day (Eastern), where the request is made. */
function whenFrom(today: string, day: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days > 1) return `in ${days} days`;
  return days === -1 ? "yesterday" : `${-days} days ago`;
}

/** What's due or pending after a denial, from the central rules (perm/calculators/denialReview.ts). */
export function denialLine(values: DenialReviewInput & DolReviewInput, side: CaseSide, today: string): { text: string; late: boolean } | null {
  const step = denialStanding(values);
  if (!step || step === "certified") return null;
  const words = DENIAL_WORDS[side];
  const due = denialReviewDeadline(values);
  if (due) {
    const late = due.date < today;
    return { text: words[late ? "late" : "due"](due.kind, longDate(due.date) ?? due.date, whenFrom(today, due.date)), late };
  }
  const said: Partial<Record<typeof step, string>> = { reconsidering: words.reconsidering, "request-balca": words.requestBalca, over: words.over, "balca-decided": `${BALCA_DECIDED}.` };
  return { text: said[step] || "Waiting on BALCA's decision.", late: false };
}
