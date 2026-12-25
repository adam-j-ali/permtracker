"use client";

import type { CaseType } from "@convex/lib/perm/workVisa";
import * as React from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { cn } from "@/lib/utils";
import { petitionFormOf, type CaseStatus, type EbCategory, type ProgressStatus } from "@/lib/perm";
import { caseTitle } from "@convex/lib/caseLabel";

export interface CaseForSelection {
  _id: string;
  employerName: string;
  /** The name its owner gave the case (convex/lib/caseLabel.ts). */
  roadName?: string;
  /** The client and DOL's case number, on a case with no name and no employer to go by (convex/lib/caseWhose.ts). */
  beneficiaryIdentifier?: string;
  caseNumber?: string;
  positionTitle: string;
  caseStatus: CaseStatus;
  /** What the tag needs to name a road with no I-485 (caseStageVisual). */
  caseType?: CaseType | null;
  caseBasis?: unknown;
  i485FilingDate?: string | null;
  /** Says the form the petition is on (petitionFormOf). */
  ebCategory?: EbCategory | null;
  progressStatus: ProgressStatus;
  createdAt: number;
}

export interface CaseSelectionItemProps {
  case: CaseForSelection;
  isSelected: boolean;
  onToggle: (id: string) => void;
}

/**
 * CaseSelectionItem - A single selectable case row in the case selection modal.
 *
 * Features:
 * - Checkbox on left for selection
 * - Employer name + position title (truncated if long)
 * - Status badge on right
 */
export function CaseSelectionItem({
  case: caseData,
  isSelected,
  onToggle,
}: CaseSelectionItemProps) {
  const handleClick = () => {
    onToggle(caseData._id);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggle(caseData._id);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      className={cn(
        "flex items-center gap-3 px-3 py-2.5 border-b border-border/50 cursor-pointer transition-colors duration-150",
        "hover:bg-accent/10 motion-safe:hover:-translate-y-[1px] motion-safe:active:translate-y-0 active:shadow-hard-sm transition-[color,background-color,border-color,box-shadow,transform]",
        isSelected && "bg-tint"
      )}
      data-testid={`case-selection-item-${caseData._id}`}
    >
      {/* Checkbox */}
      <Checkbox
        checked={isSelected}
        onCheckedChange={() => onToggle(caseData._id)}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Select ${caseTitle(caseData)}`}
        className="shrink-0"
      />

      {/* Case Info */}
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm truncate" title={caseTitle(caseData)} data-private>
          {caseTitle(caseData)}
        </p>{" "}
        <p
          className="text-sm text-muted-foreground truncate"
          title={caseData.positionTitle}
        >
          {caseData.positionTitle}
        </p>
      </div>

      {/* Status Badge */}
      <CaseStageBadge stage={caseData.caseStatus} petitionForm={petitionFormOf(caseData)} of={caseData} className="shrink-0" />
    </div>
  );
}
