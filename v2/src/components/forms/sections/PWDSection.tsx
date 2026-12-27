"use client";

import { PwdRfiFields, PwdReviewFields } from "./DolReviewFields";
import { PwdDays, PwdNumberField, PwdWageFields } from "./PwdFields";

/**
 * The wage request part of the case form, every box on one page. A person's own case asks the same boxes on one page of
 * its guide (recruitmentGuide/GuidePanel.tsx), so a field, its label and its checks are drawn once, in PwdFields.tsx.
 */
export function PWDSection({
  offeredWageOpen = false,
  reviewOpen = false,
}: {
  /** Whether a case may keep the wage the employer offers yet (OFFERED_WAGE_OPEN); one already held always shows. */
  offeredWageOpen?: boolean;
  /** Whether a case may keep a wage review yet (DOL_REVIEW_STEPS_OPEN); one already held always shows. */
  reviewOpen?: boolean;
}) {
  return (
    <div className="@container space-y-4">
      <div className="grid [&>*]:min-w-0 grid-cols-1 gap-4 md:grid-cols-3">
        <PwdDays />
        <PwdRfiFields />
        <PwdNumberField />
        <PwdWageFields offeredWageOpen={offeredWageOpen} />
      </div>
      <PwdReviewFields open={reviewOpen} />
    </div>
  );
}
