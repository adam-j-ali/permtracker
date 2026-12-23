import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { pwdReviewDue, type PwdReviewInput } from "@convex/lib/perm/calculators/pwdReview";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { cn } from "@/lib/utils";

const RULE = "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-D/section-656.41";

/**
 * The last day the employer can ask DOL to look at a wage determination again, while that day is still ahead and the
 * PERM isn't filed on it. Only the employer can ask, so the person's own page says whose move it is.
 */
export function PwdReviewNote({ caseData, today, own = false, className }: { caseData: PwdReviewInput; today: string; own?: boolean; className?: string }): ReactNode {
  const due = pwdReviewDue(caseData, today);
  if (!due) return null;
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      <KeepWhole>{`If this wage looks wrong, ${own ? "your employer" : "the employer"} can ask DOL to review it by ${longDate(due) ?? due}, 30 days after the determination.`}</KeepWhole>{" "}
      <NewTabLink inline href={RULE}>
        20 CFR 656.41(a)
      </NewTabLink>
    </p>
  );
}
