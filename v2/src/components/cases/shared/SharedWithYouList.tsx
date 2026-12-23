"use client";

/**
 * "Cases shared with you": the cases other accounts keep for this one and shared with it (convex/clientCaseLinks.ts),
 * on the dashboard and above the case list. Each opens read-only at /cases/shared/<link>. Nothing shows while it
 * loads or when nothing is shared: most accounts keep their own cases and never get one.
 */

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { sharedCasePath } from "@convex/lib/clientCaseLinks";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { canonicalStatus } from "@/lib/caseStatusVocabulary";
import { keepWhole } from "@/components/ui/keep-whole";
import { WIDGET_CONTAINER_CLASSES, WidgetHeader, WidgetRow } from "@/components/dashboard/widget-primitives";
import { PagedList } from "@/components/ui/paged-list";

export interface SharedCaseItem {
  linkId: Id<"clientCaseLinks">;
  title: string;
  positionTitle: string;
  caseStatus: string;
  petitionForm?: string;
  liveStatus: string | null;
  sharedBy: string;
}

/** The list itself, given its rows: what the pages draw, and what a test draws from sample rows. */
export function SharedWithYouView({ items, className }: { items: readonly SharedCaseItem[]; className?: string }): ReactNode {
  return (
    <section aria-labelledby="shared-with-you-title" className={cn(WIDGET_CONTAINER_CLASSES, className)}>
      <WidgetHeader id="shared-with-you-title" title="Cases shared with you" count={items.length} />
      <PagedList listClassName="divide-y divide-border px-5" items={items} noun="cases" label="Cases shared with you" render={(item) => (
          <li key={item.linkId}>
            <WidgetRow
              href={sharedCasePath(item.linkId)}
              title={keepWhole(item.title)}
              detail={keepWhole(`${item.positionTitle ? `${item.positionTitle}. ` : ""}Shared by ${item.sharedBy}. Read-only.`)}
              aside={item.liveStatus ? canonicalStatus(item.liveStatus) : formatCaseStatus(item.caseStatus, item.petitionForm)}
            />
          </li>
        )} />
    </section>
  );
}

export function SharedWithYouList({ className }: { className?: string } = {}): ReactNode {
  const items = useQuery(api.clientCaseLinks.sharedWithMe, {});
  if (!items || items.length === 0) return null;
  return <SharedWithYouView items={items} className={className} />;
}
