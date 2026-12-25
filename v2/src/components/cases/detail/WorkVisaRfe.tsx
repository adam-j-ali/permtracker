"use client";

/**
 * The requests for evidence on an H-1B's or H-2's own petition (the I-129). Whoever manages the case for a client adds
 * them in the case form's petition part, which the card opens. The person whose case it is has no case form, so theirs
 * are added, changed and removed here (StepRfe), and any older ones are listed below.
 */

import { rfeEntriesOn, type CaseType } from "@/lib/perm";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { keepWhole } from "@/components/ui/keep-whole";
import { buildEditUrl } from "@/lib/cases/editDeepLinks";
import { stepRfeOf, stepSentChoices, storedRfeEntries } from "@/lib/myCase/stepRfe";
import type { Id } from "@convex/_generated/dataModel";
import { CardEditLink } from "./CardEditLink";
import { ResponseEntryGrid } from "./ResponseEntryGrid";
import { StepRfe } from "./StepRfe";
import { CARD_TITLE } from "@/lib/pageTitle";

export function WorkVisaRfe({ caseId, kind, caseData }: { caseId: string; kind: Exclude<CaseType, "green-card">; caseData: object }) {
  const side = useOnboardingOptional()?.side ?? null;
  const c: Record<string, unknown> = { ...caseData, caseType: kind };
  const requests = rfeEntriesOn(storedRfeEntries(c.rfeEntries), "I-129");

  // The same test the edit page sends the person back by.
  if (side !== "waiting" || c.isSample === true) {
    return requests.length > 0 ? (
      <CardEditLink href={buildEditUrl(caseId, kind === "h1b" ? "h1bFilingDate" : "h2PetitionFilingDate")} label="Edit the I-129 requests for evidence">
        <ResponseEntryGrid type="RFE" form="I-129" subtitle="USCIS" entries={requests} emptyDescription="" />
      </CardEditLink>
    ) : null;
  }

  if (requests.length === 0 && stepSentChoices("I-129", c).length === 0) return null;
  const newest = stepRfeOf(requests, "I-129");
  const older = requests.filter((e) => e !== newest && e.id !== newest?.id);
  return (
    <section aria-labelledby="work-visa-rfe" className="object p-4 sm:p-6">
      <h2 id="work-visa-rfe" className={CARD_TITLE}>
        {keepWhole(`From USCIS on the ${kind === "cw1" ? "I-129CW" : "I-129"} petition`)}
      </h2>{" "}
      <StepRfe caseId={caseId as Id<"cases">} caseData={c} form="I-129" heading="h3" />
      {older.length > 0 ? (
        <div className="mt-6">
          <ResponseEntryGrid type="RFE" form="I-129" subtitle="Earlier" entries={older} emptyDescription="" />
        </div>
      ) : null}
    </section>
  );
}
