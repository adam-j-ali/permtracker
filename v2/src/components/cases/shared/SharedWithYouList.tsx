"use client";

/**
 * "Cases shared with you": the cases other accounts keep for this one and shared with it (convex/clientCaseLinks.ts),
 * on both homes, above the case list and on the timeline. Each opens read-only at /cases/shared/<link>. Nothing shows while it
 * loads or when nothing is shared: most accounts keep their own cases and never get one.
 */

import type { ReactNode } from "react";
import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { sharedCasePath } from "@convex/lib/clientCaseLinks";
import { LiveStatusChip } from "@/components/cases/LiveStatusChip";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import type { CaseStatus } from "@/lib/perm";
import { keepWhole } from "@/components/ui/keep-whole";
import { WIDGET_LIST, WidgetHeader, WidgetRow } from "@/components/dashboard/widget-primitives";
import { PagedList } from "@/components/ui/paged-list";

export interface SharedCaseItem {
  linkId: Id<"clientCaseLinks">;
  title: string;
  positionTitle: string;
  caseStatus: CaseStatus;
  petitionForm?: string;
  liveStatus: string | null;
  sharedBy: string;
}

/** The list itself, given its rows: what the pages draw, and what a test draws from sample rows. */
export function SharedWithYouView({ items, className }: { items: readonly SharedCaseItem[]; className?: string }): ReactNode {
  return (
    <section aria-labelledby="shared-with-you-title" className={className}>
      <WidgetHeader id="shared-with-you-title" title="Cases shared with you" count={items.length} />
      <PagedList listClassName={WIDGET_LIST} items={items} noun="cases" label="Cases shared with you" render={(item) => (
          <li key={item.linkId}>
            <WidgetRow
              split
              href={sharedCasePath(item.linkId)}
              title={keepWhole(item.title)}
              detail={keepWhole(`${item.positionTitle ? `${item.positionTitle}. ` : ""}Shared by ${item.sharedBy}. Read-only.`)}
              aside={item.liveStatus ? <LiveStatusChip status={item.liveStatus} quiet /> : <CaseStageBadge stage={item.caseStatus} petitionForm={item.petitionForm} />}
            />
          </li>
        )} />
    </section>
  );
}

/** The cases shared with this account; undefined while they load. */
export function useSharedCases(): SharedCaseItem[] | undefined {
  return useQuery(api.clientCaseLinks.sharedWithMe, {});
}

export function SharedWithYouList({ className }: { className?: string } = {}): ReactNode {
  const items = useSharedCases();
  if (!items || items.length === 0) return null;
  return <SharedWithYouView items={items} className={className} />;
}
