"use client";

/**
 * Under an H-1B case's own steps while one waits: the LCA's legal clock (DOL decides within 7 working days of receiving
 * it, 20 CFR 655.740(a)(1), read Dec 14 2026) and how long an H-1B petition took for the people who shared their dates,
 * with premium processing and without (the hourly build's h1b-premium and h1b-regular steps). Nothing once both are
 * decided, and no reported line when too few people have reported it.
 */
import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import type { ReportedStep } from "@/lib/caseStepEstimates";
import { formatInt } from "@/lib/format";

const median = (r: ReportedStep | null | undefined, words: string): string | null =>
  r && r.median !== null ? `${formatInt(r.median)} days ${words} (${formatInt(r.n)} ${r.n === 1 ? "person" : "people"})` : null;

export function H1bWaitNote({ caseData }: { caseData: Record<string, unknown> }): ReactNode {
  const lcaWaiting = Boolean(caseData.lcaFilingDate) && !caseData.lcaCertificationDate;
  const petitionWaiting = Boolean(caseData.h1bFilingDate) && !caseData.h1bApprovalDate && !caseData.h1bDenialDate;
  const { figures } = useStepFigures(petitionWaiting, null, null);
  if (!lcaWaiting && !petitionWaiting) return null;
  const parts = petitionWaiting ? [median(figures?.h1b?.premium, "with premium processing"), median(figures?.h1b?.regular, "without")].flatMap((x) => x ?? []) : [];
  return (
    <div className="space-y-2 text-base">
      {lcaWaiting ? (
        <p>
          <KeepWhole>DOL decides an LCA within 7 working days of receiving it.</KeepWhole>
        </p>
      ) : null}{" "}
      {parts.length > 0 ? (
        <p>
          <KeepWhole>{`For the people who shared their dates, an H-1B petition took a median of ${parts.join(", and ")}.`}</KeepWhole>
        </p>
      ) : null}
    </div>
  );
}
