"use client";

/**
 * The requests for evidence on an H-1B's or H-2's own petition (the I-129). Whoever manages the case for a client adds
 * them in the case form's petition part, which their card opens (WorkVisaRfe). The person whose case it is has no case
 * form, so theirs are added, changed and removed on the petition's step (PetitionRequests), any older ones listed below.
 */

import { rfeEntriesOn, type CaseType } from "@/lib/perm";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import { stepRfeOf, stepSentChoices, storedRfeEntries } from "@/lib/myCase/stepRfe";
import type { Id } from "@convex/_generated/dataModel";
import { CardEditLink } from "./CardEditLink";
import { ResponseEntryGrid } from "./ResponseEntryGrid";
import { StepRfe } from "./StepRfe";

interface RequestsProps {
  caseId: string;
  kind: Exclude<CaseType, "green-card">;
  caseData: object;
}

/** The case's requests, and whether they're changed on its page: the same test the edit page sends the person back by. */
function useRequests({ kind, caseData }: Pick<RequestsProps, "kind" | "caseData">) {
  const side = useOnboardingOptional()?.side ?? null;
  const c: Record<string, unknown> = { ...caseData, caseType: kind };
  return { c, requests: rfeEntriesOn(storedRfeEntries(c.rfeEntries), "I-129"), inPlace: side === "waiting" && c.isSample !== true };
}

export function WorkVisaRfe({ caseId, kind, caseData }: RequestsProps) {
  const { requests, inPlace } = useRequests({ kind, caseData });
  return !inPlace && requests.length > 0 ? (
    <CardEditLink href={buildEditUrl(caseId, kind === "h1b" ? "h1bFilingDate" : "h2PetitionFilingDate")} label="Edit the I-129 requests for evidence">
      <ResponseEntryGrid type="RFE" form="I-129" subtitle="USCIS" entries={requests} emptyDescription="" />
    </CardEditLink>
  ) : null;
}

export function PetitionRequests({ caseId, kind, caseData }: RequestsProps) {
  const { c, requests, inPlace } = useRequests({ kind, caseData });
  if (!inPlace) return null;
  if (requests.length === 0 && stepSentChoices("I-129", c).length === 0) return null;
  const newest = stepRfeOf(requests, "I-129");
  const older = requests.filter((e) => e !== newest && e.id !== newest?.id);
  return (
    <>
      <StepRfe caseId={caseId as Id<"cases">} caseData={c} form="I-129" />{" "}
      {older.length > 0 ? (
        <div className="mt-6">
          <ResponseEntryGrid type="RFE" form="I-129" subtitle="Earlier" entries={older} emptyDescription="" />
        </div>
      ) : null}
    </>
  );
}
