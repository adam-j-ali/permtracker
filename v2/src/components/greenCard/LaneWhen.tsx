"use client";

import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { useRoadEstimate } from "@/components/cases/useRoadWindow";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { laneWhen } from "@/lib/greenCard/laneWhen";
import { readerToday } from "@/lib/readerToday";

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
  const courtOpen = useAsylumCourtClockOpen();
  const { estimate, figures } = useRoadEstimate(c);
  const line = laneWhen(c, { estimate, figures, courtOpen, household }, readerToday(), (d) => longDate(d) ?? d);
  return line ? (
    <p className="px-4 pb-5 text-lg font-semibold leading-snug sm:px-6">
      <KeepWhole>{line}</KeepWhole>
    </p>
  ) : null;
}
