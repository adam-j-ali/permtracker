"use client";

import { useCaseStepEstimate } from "@/components/cases/detail/CaseEstimateSection";
import { useStepFigures } from "@/hooks/useStepFigures";
import { roadEstimateWindow, tpsStepPending, type RoadWindow } from "@/lib/caseRoadView";

/**
 * When the step a person's own case is on is likely decided: the same estimate the case page's road and its DOL card
 * read (useCaseStepEstimate), or USCIS's posted time while an I-485 is pending (its figures are fetched only then).
 * Null for another road (an H-1B) or when there's no dated estimate.
 */
export function useRoadWindow(caseData: Record<string, unknown>, enabled = true): RoadWindow | null {
  const estimate = useCaseStepEstimate(caseData as never);
  const pendingI485 = enabled && !!(caseData.i485FilingDate || caseData.i485ReceiptDate) && !caseData.i485ApprovalDate && !caseData.i485DenialDate;
  // A TPS road's pending work permit or I-821 is dated by USCIS's posted time for its country (no country leaves the page).
  const pending = pendingI485 || (enabled && tpsStepPending(caseData));
  const { figures } = useStepFigures(pending, typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null);
  return enabled ? roadEstimateWindow(estimate, figures, caseData) : null;
}
