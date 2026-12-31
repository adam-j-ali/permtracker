"use client";

import { useCaseStepEstimate } from "@/components/cases/detail/CaseEstimateSection";
import { useNoteEstimate } from "@/hooks/useNoteEstimate";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { needsStepFigures, roadEstimateWindow, type RoadWindow } from "@/lib/caseRoadView";
import { nvcWindow } from "@/lib/nvcOwnDay";
import { readerToday } from "@/lib/readerToday";

/**
 * When the step a person's own case is on is likely decided: the same estimate the case page's road and its DOL card
 * read (useCaseStepEstimate), or USCIS's posted time while an I-485 or a work visa's petition is pending (its figures are
 * fetched only then). A case waiting on the National Visa Center has the day NVC should reach it (src/lib/nvcOwnDay.ts),
 * never kept to be scored: it ends no step. Null when there's no dated estimate, or while an I-485 waits for its priority
 * date: the caller passes the case with its bulletin reading on it (useVisaCurrent).
 */
export function useRoadWindow(caseData: Record<string, unknown>): RoadWindow | null {
  const { window } = useRoadEstimate(caseData);
  const today = readerToday();
  const { own } = useNvcOwnDay(window ? null : caseData, today);
  return window ?? nvcWindow(own, today);
}

/** That window with what it was read from, for a caller that says it in a sentence (src/lib/greenCard/laneWhen.ts). */
export function useRoadEstimate(
  caseData: Record<string, unknown>,
  /** False where the estimate is only a first drawing of the page (CaseOpening): nothing is written from it. */
  note = true,
) {
  const estimate = useCaseStepEstimate(caseData as never);
  // A pending petition or I-485, or a TPS road's pending step (dated by USCIS's posted time for its country; no country
  // leaves the page): the one rule, needsStepFigures.
  const { figures, pending } = useStepFigures(needsStepFigures(caseData), typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null, caseData.caseBasis ?? null, caseData);
  const w = roadEstimateWindow(estimate, figures, caseData);
  useNoteEstimate(note && typeof caseData._id === "string" ? caseData._id : null, w);
  return { window: w, estimate, figures, pending: pending && !w };
}
