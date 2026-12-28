"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react";

import { atAsylumOffice } from "@convex/lib/caseOutcomes";
import { daysBetweenOrNull, easternDay } from "@convex/lib/time";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ASYLUM_REPORTED_HREF, AsylumWaitBars, interviewSentence } from "@/components/uscis/AsylumWaits";
import { useAsylumFigures } from "@/hooks/useAsylumFigures";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { dayCount } from "@/lib/myCase/roadGlance";
import { SavedFactAsk } from "./SavedFactAsk";

/**
 * Under the asylum step of a case the asylum office still has, on the person's own page and a firm's: how long each step
 * took for the people reported here, the same bars the I-589's page draws. The case's own days stay on the step's line above.
 * Nothing until there's enough to show (src/lib/asylumFigures.ts).
 *
 * `own` is the person's own page: there alone, once they allow it (the `asylumWait` use), the days since their I-589 was
 * filed stand beside those waits.
 */
export function AsylumStepWaits({ caseData, own = false, className }: { caseData: Record<string, unknown>; own?: boolean; className?: string }) {
  const figures = useAsylumFigures(atAsylumOffice(caseData));
  if (!figures || figures.all.length === 0) return null;
  const interview = interviewSentence(figures);
  return (
    <div className={className}>
      <p className="font-semibold">How long each asylum step took, as people report it</p>{" "}
      {own ? <OwnWait filedOn={caseData.i589FilingDate} /> : null}{" "}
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

/** The days since this I-589 was filed, or the one question whether to show them. */
function OwnWait({ filedOn }: { filedOn: unknown }) {
  const { on } = useSavedFactUse("asylumWait");
  const days = typeof filedOn === "string" ? daysBetweenOrNull(filedOn, easternDay()) : null;
  if (days === null || days < 0) return null;
  if (!on) return <SavedFactAsk uses={["asylumWait"]} className="mt-3" />;
  const weeks = Math.round(days / 7);
  return (
    <p className="mt-1 text-base font-semibold leading-relaxed">
      <KeepWhole>{`${dayCount(days)} since this I-589 was filed${weeks > 1 ? `, about ${weeks} weeks` : ""}.`}</KeepWhole>
    </p>
  );
}
