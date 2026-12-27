"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { atAsylumOffice } from "@convex/lib/caseOutcomes";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ASYLUM_REPORTED_HREF, AsylumWaitBars, interviewSentence } from "@/components/uscis/AsylumWaits";
import { useAsylumFigures } from "@/hooks/useAsylumFigures";

/**
 * Under the asylum step of a case the asylum office still has, on the person's own page and a firm's: how long each step
 * took for the people reported here, the same bars the I-589's page draws. The case's own days stay on the step's line above.
 * Nothing until there's enough to show (src/lib/asylumFigures.ts).
 */
export function AsylumStepWaits({ caseData, className }: { caseData: Record<string, unknown>; className?: string }) {
  const figures = useAsylumFigures(atAsylumOffice(caseData));
  if (!figures || figures.all.length === 0) return null;
  const interview = interviewSentence(figures);
  return (
    <div className={className}>
      <p className="font-semibold">How long each asylum step took, as people report it</p>{" "}
      {interview ? (
        <p className="mt-1 text-base leading-relaxed">
          <KeepWhole>{interview}</KeepWhole>
        </p>
      ) : null}{" "}
      <AsylumWaitBars figures={figures} className="mt-3" />{" "}
      <Link href={ASYLUM_REPORTED_HREF} className="link inline-flex min-h-11 items-center gap-1 text-base font-semibold">
        Each asylum office&apos;s waits <ArrowRightIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
      </Link>
    </div>
  );
}
