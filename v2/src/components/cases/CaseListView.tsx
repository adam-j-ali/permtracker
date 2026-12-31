/**
 * CaseListView Component
 *
 * Container for list view with auto-grouping based on sort field.
 * Renders grouped cases under sticky group headings.
 *
 * @module components/cases/CaseListView
 */

"use client";

import { useMemo } from "react";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { CaseListRow } from "./CaseListRow";
import { onCaseArrowKeys } from "./caseArrowKeys";
import type { ListColumn } from "./listColumns";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import type { CaseListSortField } from "@convex/lib/caseListTypes";
import { keepWhole } from "@/components/ui/keep-whole";
import { getDaysUntilDeadline } from "@/lib/status/urgency";
import { calculateUrgency } from "@convex/lib/dashboardHelpers";
import type { UrgencyGroup } from "@convex/lib/dashboardTypes";

export interface CaseListViewProps {
  /** Cases to display */
  cases: CaseCardData[];
  /** Current sort field (determines grouping) */
  sortBy: CaseListSortField;
  /** Whether selection mode is active */
  selectionMode: boolean;
  /** Set of selected case IDs */
  selectedCaseIds: Set<string>;
  /** The extra dates every row shows. */
  columns?: readonly ListColumn[];
  /** Selection callback */
  onSelect: (id: string) => void;
  /** The row menu's delete and close, each asking first. */
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}

// ============================================================================
// Types
// ============================================================================

interface CaseGroup {
  key: string;
  label: string;
  cases: CaseCardData[];
}

// ============================================================================
// Grouping Logic
// ============================================================================

function groupCases(
  cases: CaseCardData[],
  sortBy: CaseListSortField
): CaseGroup[] {
  if (cases.length === 0) return [];

  // Determine grouping strategy based on sort field
  switch (sortBy) {
    case "employer":
      return groupByEmployer(cases);
    case "deadline":
      return groupByDeadline(cases);
    case "status":
      return groupByStatus(cases);
    case "favorites":
      return groupByFavorites(cases);
    default:
      // For other sorts (updated, pwdFiled, etc.), show flat list
      return [{ key: "all", label: "", cases }];
  }
}

function groupByEmployer(cases: CaseCardData[]): CaseGroup[] {
  const groups = new Map<string, CaseCardData[]>();

  for (const c of cases) {
    const firstLetter = c.employerName.charAt(0).toUpperCase();
    const key = /[A-Z]/.test(firstLetter) ? firstLetter : "#";
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key)!.push(c);
  }

  // Sort alphabetically
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => {
    if (a === "#") return 1;
    if (b === "#") return -1;
    return a.localeCompare(b);
  });

  return sortedKeys.map((key) => ({
    key,
    label: key,
    cases: groups.get(key)!,
  }));
}

type DeadlineGroupKey =
  | "overdue"
  | "today"
  | "this_week"
  | "this_month"
  | "later"
  | "no_deadline";

const URGENCY_GROUP: Record<UrgencyGroup, DeadlineGroupKey> = {
  overdue: "overdue",
  thisWeek: "this_week",
  thisMonth: "this_month",
  later: "later",
};

/**
 * The dashboard's groups (calculateUrgency: within 7 days is this week, within 30 this month), so a deadline 18 days
 * out sits under "This month" on both pages. The list counted to the end of the calendar week and month, and the same
 * deadline read "This month" on the dashboard and "Later" here. Today keeps a group of its own.
 */
function groupByDeadline(cases: CaseCardData[]): CaseGroup[] {
  const groups: Record<DeadlineGroupKey, CaseCardData[]> = {
    overdue: [],
    today: [],
    this_week: [],
    this_month: [],
    later: [],
    no_deadline: [],
  };

  for (const c of cases) {
    if (!c.nextDeadline) {
      groups.no_deadline.push(c);
      continue;
    }

    // The same count the row's countdown chip shows.
    const days = getDaysUntilDeadline(c.nextDeadline);
    if (days === 0) {
      groups.today.push(c);
      continue;
    }
    groups[URGENCY_GROUP[calculateUrgency(days)]].push(c);
  }

  const groupOrder: Array<{ key: DeadlineGroupKey; label: string }> = [
    { key: "overdue", label: "Overdue" },
    { key: "today", label: "Today" },
    { key: "this_week", label: "This week" },
    { key: "this_month", label: "This month" },
    { key: "later", label: "Later" },
    { key: "no_deadline", label: "No deadline" },
  ];

  return groupOrder
    .filter(({ key }) => groups[key].length > 0)
    .map(({ key, label }) => ({
      key,
      label,
      cases: groups[key],
    }));
}

function groupByStatus(cases: CaseCardData[]): CaseGroup[] {
  const statusOrder = ["pwd", "recruitment", "eta9089", "i140", "closed"];

  const groups = new Map<string, CaseCardData[]>();

  for (const c of cases) {
    const status = c.caseStatus;
    if (!groups.has(status)) {
      groups.set(status, []);
    }
    groups.get(status)!.push(c);
  }

  return statusOrder
    .filter((status) => groups.has(status))
    .map((status) => ({
      key: status,
      label: formatCaseStatus(status),
      cases: groups.get(status)!,
    }));
}

function groupByFavorites(cases: CaseCardData[]): CaseGroup[] {
  const favorites = cases.filter((c) => c.isFavorite);
  const others = cases.filter((c) => !c.isFavorite);

  const result: CaseGroup[] = [];
  if (favorites.length > 0) {
    result.push({ key: "favorites", label: "Bookmarked", cases: favorites });
  }
  if (others.length > 0) {
    result.push({ key: "others", label: "Others", cases: others });
  }
  return result;
}

// ============================================================================
// Component
// ============================================================================

export function CaseListView({
  cases,
  sortBy,
  selectionMode,
  selectedCaseIds,
  columns,
  onSelect,
  onDeleteRequest,
  onArchiveRequest,
}: CaseListViewProps) {
  const groups = useMemo(() => groupCases(cases, sortBy), [cases, sortBy]);
  // The last USCIS update takes a column only while a shown case has one.
  const showUpdate = cases.some((c) => c.uscisUpdate);

  return (
    <div className="border-x border-t border-border bg-card" onKeyDown={onCaseArrowKeys}>
      {groups.map((group) => (
        <div key={group.key}>
          {/* Group header - only show if there’s a label */}
          {group.label && (
            <div className="sticky top-16 z-20 border-b border-border bg-muted px-4 py-2">
              <h3 className="text-sm font-semibold">
                {keepWhole(group.label)}{" "}
                <span className="font-normal text-muted-foreground">{group.cases.length}</span>
              </h3>
            </div>
          )}

          {group.cases.map((caseData) => (
            <CaseListRow
              key={caseData._id}
              caseData={caseData}
              isSelected={selectedCaseIds.has(caseData._id)}
              onSelect={onSelect}
              selectionMode={selectionMode}
              columns={columns}
              showUpdate={showUpdate}
              onDeleteRequest={onDeleteRequest}
              onArchiveRequest={onArchiveRequest}
            />
          ))}
        </div>
      ))}

      {cases.length === 0 && (
        <div className="py-12 text-center text-muted-foreground">
          No cases here
        </div>
      )}
    </div>
  );
}
