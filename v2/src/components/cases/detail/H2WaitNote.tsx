"use client";

/**
 * Under an H-2A, H-2B or CW-1 case's dates ahead while one of its decisions waits. DOL's: the application's own page has
 * when DOL usually decides one like it, from its filing season and group, so this links there and counts nothing itself.
 * USCIS's: its posted time for the visa's petition, counted from this one's filing (visaPetitionWhen).
 */
import Link from "next/link";
import type { ReactNode } from "react";

import { ExpectedSign } from "@/components/data/ExpectedSign";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { useStepFigures } from "@/hooks/useStepFigures";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { visaPetitionWhen } from "@/lib/caseStepEstimates";
import { isSeasonalApplication } from "@/lib/seasonalForms";
import { fmtISODate } from "./case-detail-utils";

export function H2WaitNote({ caseId, caseData, today }: { caseId: string; caseData: Record<string, unknown>; today: string }): ReactNode {
  const number = typeof caseData.h2CaseNumber === "string" ? caseData.h2CaseNumber.trim().toUpperCase() : "";
  const petition = !!(caseData.h2PetitionFilingDate || caseData.h2ReceiptNumber || caseData.h2PetitionApprovalDate || caseData.h2PetitionDenialDate);
  const atDol = !petition && !!(caseData.h2ApplicationDate || number) && !caseData.h2CertificationDate && !caseData.h2DenialDate;
  const { figures } = useStepFigures(!!caseData.h2PetitionFilingDate && !caseData.h2PetitionApprovalDate && !caseData.h2PetitionDenialDate, null, null);
  const when = visaPetitionWhen(caseData, figures, today, fmtISODate);
  if (atDol) {
    const href = isSeasonalApplication(number) ? dolCasePageHref(number) : null;
    if (href) {
      return (
        <NewTabLink href={href} className="min-h-11 font-semibold">
          When DOL usually decides an application like this one
        </NewTabLink>
      );
    }
    return number ? null : (
      <Link href={buildEditUrl(caseId, "h2CaseNumber")} className="link inline-flex min-h-11 items-center font-semibold">
        Add the DOL case number to see when DOL usually decides it
      </Link>
    );
  }
  return when ? (
    <div className="space-y-2 text-base">
      <p>
        <KeepWhole>{when.line}</KeepWhole>
      </p>{" "}
      <ExpectedSign w={when.w} today={today} />
    </div>
  ) : null;
}
