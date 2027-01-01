import type { ReactNode } from "react";

import { PWD_REVIEW_OUTCOME_LABELS, type DolReviewFacts } from "@convex/lib/dolReviewSteps";
import { longDate } from "@convex/lib/months";
import { pwdReviewDue, type PwdReviewInput } from "@convex/lib/perm/calculators/pwdReview";
import { pwdReviewStanding } from "@convex/lib/perm/deadlines/dolReviewDeadlines";
import { eta9089Filed } from "@convex/lib/perm/filed";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { cn } from "@/lib/utils";

const RULE = "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-D/section-656.41";

/** Where a wage review the case keeps stands, and the last day to ask for the next one while it's ahead and still useful. */
export function pwdReviewLine(c: PwdReviewInput & DolReviewFacts, today: string): string | null {
  const at = pwdReviewStanding(c);
  if (!at) return null;
  const day = (iso: string) => longDate(iso) ?? iso;
  if (at.state === "waiting") return `${at.step.name}: requested ${day(at.since)}, waiting for ${at.step.key === "balca" ? "BALCA" : "DOL"}'s answer.`;
  const outcome = at.outcome ? PWD_REVIEW_OUTCOME_LABELS[at.outcome as keyof typeof PWD_REVIEW_OUTCOME_LABELS] : null;
  const said = `${at.step.name}: answered ${day(at.on)}${outcome ? `. ${outcome}` : ""}.`;
  const ahead = at.next && at.due && at.due >= today && c.caseStatus !== "closed" && !eta9089Filed(c);
  return ahead ? `${said} The last day to ask for ${at.next!.key === "director" ? "Center Director" : "BALCA"} review is ${day(at.due!)}, 30 days after that answer.` : said;
}

/**
 * The last day the employer can ask DOL to look at a wage determination again, while that day is still ahead and the
 * PERM isn't filed on it, or where a review it asked for stands. Only the employer can ask, so the person's own page says
 * whose move it is.
 */
export function PwdReviewNote({ caseData, today, own = false, className }: { caseData: PwdReviewInput; today: string; own?: boolean; className?: string }): ReactNode {
  const due = pwdReviewDue(caseData, today);
  const line =
    pwdReviewLine(caseData, today) ??
    (due ? `If this wage looks wrong, ${own ? "your employer" : "the employer"} can ask DOL to review the wage by ${longDate(due) ?? due}, 30 days after the determination.` : null);
  if (!line) return null;
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      <KeepWhole>{line}</KeepWhole>{" "}
      <NewTabLink inline href={RULE}>
        {due ? "20 CFR 656.41(a)" : "20 CFR 656.41"}
      </NewTabLink>
    </p>
  );
}
