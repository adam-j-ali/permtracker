"use client";

/**
 * How long the I-485 and the work permit take, on the case page's green card tab: three kinds of figure for each
 * step, each named and marked with its kind (`data-source-kind`, the way every figure card on the site is): USCIS's
 * posted time, our count of the receipts we check, and the cases people reported. Each is read against the case's
 * own dates while the step is pending (src/lib/caseStepEstimates.ts). The biometrics appointment has people's reports
 * alone: USCIS posts no time for it and publishes no queue.
 *
 * The figures come from /api/step-estimates, which takes no case data, so the case's dates stay in the page.
 */

import Link from "next/link";
import { HourglassMediumIcon } from "@phosphor-icons/react";

import { Figure, FigureRow } from "@/components/data/FigureRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { biometricsEstimate, stepEstimates, type EstimateCaseDates, type EstimateStep } from "@/lib/caseStepEstimates";
import { readerToday } from "@/lib/readerToday";
import { caseMonthSentence } from "@/lib/uscisMonthPace";
import { travelDocumentOnAsylum, workPermitOnAsylum } from "@convex/lib/perm/greenCard";
import { useStepFigures } from "@/hooks/useStepFigures";
import { WorkPermitCounts } from "./WorkPermitCounts";

const STEPS: readonly { step: EstimateStep; title: string }[] = [
  { step: "i485", title: "The I-485" },
  { step: "ead", title: "The work permit (I-765)" },
  { step: "ap", title: "The travel document (I-131)" },
];

/** The day USCIS received the step's form, else the day it was filed. */
const filedOn = (step: EstimateStep, c: EstimateCaseDates): string | null | undefined =>
  step === "i485" ? (c.i485ReceiptDate ?? c.i485FilingDate) : step === "ead" ? c.eadFilingDate : c.apFilingDate;

export function StepEstimatesCard({
  caseData,
  permitCounts = false,
}: {
  caseData: EstimateCaseDates & { i485FieldOffice?: string | null };
  /** The work permit's category counts too: the case manager's tab, where no step fold shows them. */
  permitCounts?: boolean;
}) {
  const { figures, failed } = useStepFigures(true, caseData.i485FieldOffice ?? null, (caseData as Record<string, unknown>).caseBasis);
  const biometrics = figures ? biometricsEstimate(figures, caseData, readerToday()) : null;

  return (
    <section aria-label="How long these steps take" className="detail-card">
      <div className="detail-card-head ch-i485">
        <h2 className="flex items-center gap-1.5">
          <HourglassMediumIcon className="h-3.5 w-3.5" aria-hidden="true" />
          How long these steps take
        </h2>
      </div>
      <div className="space-y-5 p-4">
        <p className="text-sm text-soft">
          Three kinds of figure, each named: USCIS&rsquo;s own posted time, our count of the receipts we check, and the
          cases people reported. Each is dated, and none is a promise about your case.
        </p>{" "}
        {failed ? (
          <p className="text-sm text-data-warn-ink">The figures couldn&rsquo;t be read just now. Try again in a minute.</p>
        ) : !figures ? (
          <p className="text-sm text-soft">Reading the figures&hellip;</p>
        ) : (
          // The travel document only on a case that applied for one; any step the figures don't carry is left out.
          // An asylum case's papers filed before its I-485 are other categories than the ones these times are for.
          STEPS.filter(({ step }) => !(step === "ead" && workPermitOnAsylum(caseData)) && !(step === "ap" && travelDocumentOnAsylum(caseData)) && (step !== "ap" || Boolean(caseData.apFilingDate || (caseData as Record<string, unknown>).apReceiptNumber)) && Boolean(figures.steps[step])).map(({ step, title }) => (
            <div key={step} className="space-y-2">
              <h3 className="text-sm font-semibold">
                <KeepWhole>{title}</KeepWhole>
              </h3>{" "}
              <FigureRow>
                {stepEstimates(step, figures, caseData).map((f) => (
                  <Figure key={f.kind} kind={f.kind} label={f.label} value={f.value} note={f.note} />
                ))}
              </FigureRow>{" "}
              {figures.thisMonth?.[step] ? (
                <p className="text-sm">
                  <KeepWhole>{caseMonthSentence(figures.thisMonth[step], filedOn(step, caseData))}</KeepWhole>{" "}
                  <Link href={`/uscis-decisions/${figures.thisMonth[step].form.toLowerCase()}`} className="link">See this month by day</Link>
                </p>
              ) : null}{" "}
              {step === "ead" && permitCounts ? <WorkPermitCounts caseData={caseData as Record<string, unknown>} step="ead" /> : null}{" "}
              {step === "i485" && biometrics ? (
                <div className="space-y-2 pt-3">
                  <h3 className="text-sm font-semibold">The biometrics appointment</h3>{" "}
                  <FigureRow>
                    <Figure kind={biometrics.kind} label={biometrics.label} value={biometrics.value} note={biometrics.note} />
                  </FigureRow>
                </div>
              ) : null}{" "}
              {step === "ap" ? (
                <p className="text-sm">
                  More than 180 days of unlawful presence can make a trip cost you the green card, even with this document.{" "}
                  <Link href="/uscis-processing-times/i-131#waits" className="link">Read this before you travel</Link>
                </p>
              ) : null}
            </div>
          ))
        )}{" "}
        <p className="text-sm">
          <Link href="/uscis-processing-times/i-485" className="link">
            <KeepWhole>{"I-485 processing time"}</KeepWhole>
          </Link>
          {", "}
          <Link href="/uscis-processing-times/i-765" className="link">
            <KeepWhole>{"I-765 processing time"}</KeepWhole>
          </Link>
          {" and "}
          <Link href="/green-card-timelines" className="link">
            Reported green card timelines
          </Link>
        </p>
      </div>
    </section>
  );
}
