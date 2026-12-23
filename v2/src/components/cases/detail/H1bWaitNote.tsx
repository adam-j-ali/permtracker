"use client";

/**
 * Under an H-1B case's own steps while one waits: when a petition not yet filed can be (h1bPetitionWindow), the LCA's legal clock (DOL decides within 7 working days of receiving
 * it, 20 CFR 655.740(a)(1), read Dec 14 2026) and how long an H-1B petition took for the people who shared their dates,
 * with premium processing and without (the hourly build's h1b-premium and h1b-regular steps). Nothing once both are
 * decided, and no reported line when too few people have reported it. Where enough of them share this petition's premium
 * choice, the line gives the day half were approved by, counted from this petition's own filing (ownH1bPace), and says so
 * once that day has passed.
 */
import { Fragment, type ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { h1bPetitionWindow } from "@convex/lib/road/h1bPetitionWindow";
import { useStepFigures } from "@/hooks/useStepFigures";
import { ownH1bPace, type ReportedStep } from "@/lib/caseStepEstimates";
import { fmtISODate } from "./case-detail-utils";
import { formatInt } from "@/lib/format";

const median = (r: ReportedStep | null | undefined, words: string): string | null =>
  r && r.median !== null ? `${formatInt(r.median)} days ${words} (${formatInt(r.n)} ${r.n === 1 ? "person" : "people"})` : null;

export function H1bWaitNote({ caseData, today, premiumKept = false }: { caseData: Record<string, unknown>; today: string; premiumKept?: boolean }): ReactNode {
  const lcaWaiting = Boolean(caseData.lcaFilingDate) && !caseData.lcaCertificationDate;
  const petitionWaiting = Boolean(caseData.h1bFilingDate) && !caseData.h1bApprovalDate && !caseData.h1bDenialDate;
  const { figures } = useStepFigures(petitionWaiting, null, null);
  const window = h1bPetitionWindow(caseData, today);
  if (!lcaWaiting && !petitionWaiting && !window) return null;
  const own = petitionWaiting ? ownH1bPace(caseData, figures?.h1b, premiumKept) : null;
  const parts = petitionWaiting && !own ? [median(figures?.h1b?.premium, "with premium processing"), median(figures?.h1b?.regular, "without")].flatMap((x) => x ?? []) : [];
  const passed = own !== null && own.by < today;
  return (
    <div className="space-y-2 text-base">
      {lcaWaiting ? (
        <p>
          <KeepWhole>DOL decides an LCA within 7 working days of receiving it.</KeepWhole>
        </p>
      ) : null}{" "}
      {window?.map((line) => (
        <Fragment key={line}>
          <p>
            <KeepWhole>{line}</KeepWhole>
          </p>{" "}
        </Fragment>
      ))}{" "}
      {own ? (
        <p>
          <KeepWhole>
            {`Of ${formatInt(own.n)} people who shared their H-1B dates ${own.premium ? "with" : "without"} premium processing, half were approved within ${own.days} days. Counted from this filing, that ${passed ? "was" : "is"} by `}
          </KeepWhole>
          <b className="whitespace-nowrap">{fmtISODate(own.by)}</b>.{passed ? " That day has passed." : ""}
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
