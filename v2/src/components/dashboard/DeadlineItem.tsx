"use client";

import type { DeadlineItem as DeadlineItemType } from "@convex/lib/dashboardTypes";
import { countdownWords, formatDeadlineDate } from "@/components/cases/case-card.utils";
import { WidgetRow } from "./widget-primitives";
import { caseTitle, shownWorker } from "@convex/lib/caseLabel";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One deadline: the employer, what's due on its own line, the role under it,
 * then how long until it and the date. The whole row opens the case. What's due
 * and the role were one line joined by a comma, and a narrow column cut both.
 */
export default function DeadlineItem({ deadline }: { deadline: DeadlineItemType }) {
  const overdue = deadline.urgency === "overdue";
  // A person's own case may carry no employer: the person names it then (convex/lib/caseLabel.ts).
  const named = Boolean(deadline.employerName.trim());
  const role = named ? deadline.positionTitle || shownWorker(deadline.beneficiaryName) : deadline.positionTitle;
  // With no job title, the line names the person: the privacy mask blurs that part.
  const roleIsPerson = Boolean(role) && role === shownWorker(deadline.beneficiaryName);
  return (
    <WidgetRow
      href={`/cases/${deadline.caseId}`}
      title={caseTitle({ roadName: deadline.roadName, employerName: deadline.employerName, beneficiaryIdentifier: deadline.beneficiaryName }, deadline.ownTitle)}
      detail={
        <>
          <span className="block text-foreground">{keepWhole(deadline.label)}</span>{" "}
          {role ? (
            <span className="block truncate" data-private={roleIsPerson ? true : undefined}>
              {roleIsPerson ? role : keepWhole(role)}
            </span>
          ) : null}
        </>
      }
      aside={countdownWords(deadline.daysUntil)}
      asideClassName={overdue ? "text-destructive" : undefined}
      asideDetail={formatDeadlineDate(deadline.dueDate)}
      testId="deadline-item"
    />
  );
}
