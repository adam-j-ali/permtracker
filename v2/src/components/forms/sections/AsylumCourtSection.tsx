"use client";

import * as React from "react";

import { useFormSectionContextOptional } from "@/components/forms/useCaseFormSection";
import { readerToday } from "@/lib/readerToday";

import { CourtHearingsField } from "./CourtHearingsField";

/**
 * An asylum, TPS, DACA or OPT case's immigration court in the case form. Its other steps are filled in on the case's own page; the court
 * and its hearings are a list, so they're edited here, where the page's court card links. Once an asylum case may keep them
 * (convex/lib/asylumCourt.ts), it also asks how each hearing ended, when the judge decided and whether it came back; and
 * once any case may keep them (convex/lib/caseOutcomes.ts), the Notice to Appear and what the judge decided.
 */
export function AsylumCourtSection({ clockOpen, outcomesOpen = false }: { clockOpen: boolean; outcomesOpen?: boolean }) {
  const context = useFormSectionContextOptional();
  const today = React.useMemo(() => readerToday(), []);
  if (!context) return null;
  const { formData, errors, onChange } = context;
  return (
    <CourtHearingsField
      court={formData.immigrationCourt}
      hearings={formData.courtHearings || []}
      errors={errors}
      onCourtChange={(court) => onChange("immigrationCourt", court)}
      onHearingsChange={(hearings) => onChange("courtHearings", hearings)}
      clock={
        clockOpen
          ? {
              today,
              decided: formData.asylumJudgeDecisionDate,
              remanded: formData.asylumRemandDate,
              onDayChange: (field, day) => onChange(field, day),
            }
          : undefined
      }
      outcome={
        outcomesOpen
          ? {
              today,
              notice: formData.noticeToAppearDate,
              decided: formData.asylumJudgeDecisionDate,
              judged: formData.judgeOutcome,
              onChange: (field, value) => onChange(field, value),
            }
          : undefined
      }
    />
  );
}
