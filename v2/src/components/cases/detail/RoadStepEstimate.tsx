"use client";

import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { needsStepFigures, roadStepFacts, roadStepLines } from "@/lib/caseRoadView";
import { cn } from "@/lib/utils";

/**
 * Under a pending step: a green card road's I-130, I-140 or I-485, or a road with no green card at its end (TPS's or
 * DACA's work permit or decision, or the naturalization step the person is at): when it's likely decided, counted from
 * the step's own filing (roadStepLines, the one rule the cards and the timeline read). The figures are fetched only
 * while such a step is pending, and no case data leaves the page.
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
  // Fetched while the case has a step the figures date: a pending I-140 or I-485, or a TPS, DACA, naturalization, O-1
  // or OPT step (needsStepFigures, the one rule).
  const { figures } = useStepFigures(needsStepFigures(caseData), office, caseData.caseBasis ?? null);
  const line = roadStepLines(figures, caseData, (d) => longDate(d) ?? d)[step];
  // Beside it, USCIS's quarterly counts for the step (a field office's N-400s, the I-821D's median): roadStepFacts.
  const fact = roadStepFacts(figures, caseData)[step];
  if (!line && !fact) return null;
  return (
    <div className={cn("space-y-2 text-base", className)}>
      {line ? (
        <p>
          <KeepWhole>{line}</KeepWhole>
        </p>
      ) : null}{" "}
      {fact ? (
        <p>
          <KeepWhole>{fact}</KeepWhole>
        </p>
      ) : null}
    </div>
  );
}
