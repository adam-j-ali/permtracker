"use client";

/**
 * USCIS's own posted time for the kind of petition a case holds (convex/lib/petitionKind.ts), beside the day it works out
 * to: an EB-4's I-360 while it waits. Nothing while the case holds no kind, once it's decided, or when USCIS posts no
 * time for that kind.
 */
import Link from "next/link";
import type { ReactNode } from "react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { useStepFigures } from "@/hooks/useStepFigures";
import { postedKindWords, type EstimateCaseDates } from "@/lib/caseStepEstimates";
import { cn } from "@/lib/utils";
import { petitionKindOf } from "@convex/lib/petitionKind";
import { fmtISODate } from "./case-detail-utils";

interface PetitionKindTimeProps {
  caseData: Record<string, unknown>;
  className?: string;
  /** The day it works out to stands above, with the posting it comes from (RoadStepEstimate). */
  dated?: boolean;
}

export function PetitionKindTime({ caseData, className, dated = false }: PetitionKindTimeProps): ReactNode {
  const kind = petitionKindOf(caseData);
  const waiting = kind?.of === "eb4" && !caseData.i140ApprovalDate && !caseData.i140DenialDate;
  const office = typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null;
  const { figures } = useStepFigures(waiting, office, (caseData.caseBasis as string | null | undefined) ?? null);
  const words = waiting ? postedKindWords(figures, caseData as EstimateCaseDates, fmtISODate, dated && Boolean(caseData.i140FilingDate)) : null;
  if (!words) return null;
  return (
    <div className={cn("space-y-1 text-base leading-relaxed", className)} data-private>
      <p>
        <KeepWhole>{words}</KeepWhole>
      </p>{" "}
      {kind?.value === "eb4-juvenile" ? (
        <Link href="/uscis-processing-times/i-360#sij-waits" className="link inline-flex min-h-11 items-center font-semibold">
          How long juvenile petitions wait
        </Link>
      ) : null}
    </div>
  );
}
