"use client";

import type { DeadlineItem as DeadlineItemType } from "@convex/lib/dashboardTypes";
import { countdownWords, formatDeadlineDate } from "@/components/cases/case-card.utils";
import { WidgetRow } from "./widget-primitives";
import { CaseWho, hasWho } from "@/components/cases/CaseWho";
import { caseTitle } from "@convex/lib/caseLabel";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * One deadline: the employer, the person and their job under it, then what's
 * due with how long until it and the date. The whole row opens the case.
 */
export default function DeadlineItem({ deadline }: { deadline: DeadlineItemType }) {
  const overdue = deadline.urgency === "overdue";
  const c = { roadName: deadline.roadName, employerName: deadline.employerName, beneficiaryIdentifier: deadline.beneficiaryName, positionTitle: deadline.positionTitle };
  return (
    <WidgetRow
      href={`/cases/${deadline.caseId}`}
      title={caseTitle(c, deadline.ownTitle)}
      sub={hasWho(c) ? <CaseWho c={c} /> : null}
      detail={<span className="block text-foreground">{keepWhole(deadline.label)}</span>}
      aside={countdownWords(deadline.daysUntil)}
      asideClassName={overdue ? "text-destructive" : undefined}
      asideDetail={formatDeadlineDate(deadline.dueDate)}
      testId="deadline-item"
    />
  );
}
