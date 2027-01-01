"use client";

/**
 * Under the green card step once the I-485 is approved and the card hasn't come: how long the card took to arrive for
 * the people who shared their dates (the hourly build's "gc-card" step, in the step figures every case screen reads).
 * The figure is left out when too few people have reported it; the two official pages for following the card stay.
 * The USPS tracking number is typed on USPS's own page: nothing is asked or kept here.
 */
import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { formatInt } from "@/lib/format";
import { windowText } from "@/lib/reportedSummary";
import { cn } from "@/lib/utils";

export function CardMailNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const { figures } = useStepFigures(true, null, caseData.caseBasis ?? null);
  const mail = figures?.cardMail;
  const middle = mail && mail.p25 !== null && mail.p75 !== null ? `, most between ${formatInt(mail.p25)} and ${formatInt(mail.p75)}` : "";
  return (
    <div className={cn("space-y-2 text-base", className)}>
      {mail && mail.median !== null ? (
        <p>
          <KeepWhole>
            {`Half got the card within ${formatInt(mail.median)} days of approval${middle}, for ${formatInt(mail.n)} people who shared their dates in ${windowText(mail.windowDays)}.`}
          </KeepWhole>
        </p>
      ) : null}{" "}
      <CardTracking />
    </div>
  );
}

/** The two official pages for following a card in the mail: the green card's, and an OPT's or an H-4's work permit's. */
export function CardTracking({ className }: { className?: string }): ReactNode {
  return (
    <p className={className}>
      Once your USCIS account shows a USPS tracking number, follow the card on{" "}
      <a href="https://tools.usps.com/tracking/" target="_blank" rel="noopener noreferrer" className="link">
        USPS tracking
      </a>
      . If the card doesn&apos;t come,{" "}
      <a href="https://www.uscis.gov/forms/filing-guidance/how-to-track-delivery-of-uscis-issued-notices-and-documents" target="_blank" rel="noopener noreferrer" className="link">
        see what USCIS says to do
      </a>
      .
    </p>
  );
}
