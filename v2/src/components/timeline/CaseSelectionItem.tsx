"use client";

import type { CaseType } from "@convex/lib/perm/workVisa";
import { Checkbox } from "@/components/ui/checkbox";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { cn } from "@/lib/utils";
import { petitionFormOf, type CaseStatus, type EbCategory, type ProgressStatus } from "@/lib/perm";
import { CaseWho } from "@/components/cases/CaseWho";
import { caseTitle } from "@convex/lib/caseLabel";

export interface CaseForSelection {
  _id: string;
  employerName: string;
  /** The name its owner gave the case (convex/lib/caseLabel.ts). */
  roadName?: string;
  /** The client, and DOL's case number on a case with no name and no employer to go by (convex/lib/caseWhose.ts). */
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

/** One case in the timeline's picker. The whole row is its checkbox's label, so a tap anywhere on it picks the case. */
export function CaseSelectionItem({ case: caseData, isSelected, onToggle }: CaseSelectionItemProps) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 border-b border-border/50 px-3 py-2.5 text-sm transition-colors duration-150 hover:bg-accent",
        isSelected && "bg-tint"
      )}
      data-testid={`case-selection-item-${caseData._id}`}
    >
      <Checkbox checked={isSelected} onCheckedChange={() => onToggle(caseData._id)} className="shrink-0" />{" "}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold" title={caseTitle(caseData)} data-private>
          {caseTitle(caseData)}
        </span>{" "}
        <span className="block truncate text-muted-foreground" title={caseData.positionTitle || undefined}>
          <CaseWho c={caseData} />
        </span>
      </span>{" "}
      <CaseStageBadge stage={caseData.caseStatus} petitionForm={petitionFormOf(caseData)} of={caseData} className="shrink-0" />
    </label>
  );
}
