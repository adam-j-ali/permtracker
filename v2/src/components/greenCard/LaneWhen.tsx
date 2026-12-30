"use client";

import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { useRoadEstimate } from "@/components/cases/useRoadWindow";
import { StageTag } from "@/components/data/ExpectedSign";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { usePremiumFormsOpen } from "@/hooks/usePremiumFormsOpen";
import { useStepFigures } from "@/hooks/useStepFigures";
import { laneWhen } from "@/lib/greenCard/laneWhen";
import { useReaderDay } from "@/components/app/FirstReads";

type Props = { c: Record<string, unknown>; household?: boolean };

/** The line under a road on the home that says when (src/lib/greenCard/laneWhen.ts); nothing when no day is known. */
export function LaneWhen(props: Props): ReactNode {
  return (
    <ErrorBoundary fallback={<></>}>
      <Line {...props} />
    </ErrorBoundary>
  );
}

function Line({ c, household = false }: Props): ReactNode {
  const today = useReaderDay();
  const courtOpen = useAsylumCourtClockOpen();
  const premiumKept = usePremiumFormsOpen();
  const { estimate, figures } = useRoadEstimate(c);
  // An H-1B petition's wait reads what people reported, asked for only while the petition waits.
  const h1bWaits = c.caseType === "h1b" && !!c.h1bFilingDate && !c.h1bApprovalDate && !c.h1bDenialDate;
  const { figures: reported } = useStepFigures(h1bWaits, null, null);
  const line = laneWhen(c, { estimate, figures: h1bWaits ? reported : figures, courtOpen, premiumKept, household }, today, (d) => longDate(d) ?? d);
  return line ? (
    <div className="px-4 pb-5 sm:px-6">
      <p className="text-lg font-semibold leading-snug">
        <KeepWhole>{line.text}</KeepWhole>
      </p>{" "}
      {line.stage ? <StageTag stage={line.stage} className="mt-2" /> : null}
    </div>
  ) : null;
}
