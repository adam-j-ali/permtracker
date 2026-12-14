"use client";

import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { ownRoadStepPending, roadStepLines } from "@/lib/caseRoadView";
import { cn } from "@/lib/utils";

/**
 * Under a pending step of a road with no green card at its end (TPS's or DACA's work permit or decision, or the
 * naturalization step the person is at): USCIS's posted time, counted from the step's own filing (roadStepLines, the one rule the cards and the timeline read). The figures
 * are fetched only while such a step is pending, and no case data leaves the page.
 */
export function RoadStepEstimate({
  caseData,
  step,
  className,
}: {
  caseData: Record<string, unknown>;
  step: CaseRoadStepId;
  className?: string;
}): ReactNode {
  // A naturalization road's posted time is its field office's (the I-485's own field, as on that road).
  const office = typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null;
  const { figures } = useStepFigures(ownRoadStepPending(caseData), office, caseData.caseBasis ?? null);
  const line = roadStepLines(figures, caseData, (d) => longDate(d) ?? d)[step];
  if (!line) return null;
  return (
    <p className={cn("text-base", className)}>
      <KeepWhole>{line}</KeepWhole>
    </p>
  );
}
