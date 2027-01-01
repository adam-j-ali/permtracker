"use client";

import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import { WarningIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { greenCardPathOf, type GreenCardFields } from "@convex/lib/perm/greenCard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { whoseOf } from "@/lib/myCase/road";
import { TRAVEL_BAN, travelBanCaution, type TravelBanSource } from "@/lib/travelBan";
import { cn } from "@/lib/utils";

/** What the caution says it read, by the country it read. */
const READ_FROM: Record<TravelBanSource, string> = {
  citizenship:
    "We read this from the country of citizenship entered for this case. Please see the proclamation for specific applications based on nationality and exceptions.",
  birth:
    "We read this from the country of birth entered for this case. Please see the proclamation for specific applications based on nationality and exceptions.",
};

/**
 * A caution, never advice, beside the facts a case finishing abroad is read by: when its country of citizenship, or
 * else its country of birth, is one the travel proclamation lists (src/lib/travelBan.ts), it may apply, with the
 * proclamation one tap away. The line says which country it read. Nothing for an adjustment, an undecided path or a
 * country not listed.
 */
export function TravelBanNote({ caseData, className, who }: { caseData: Record<string, unknown>; className?: string; who?: string }): ReactNode {
  const consular = greenCardPathOf(caseData as GreenCardFields) === "consular";
  const caution = travelBanCaution({
    countryOfBirth: caseData.countryOfBirth as string | null | undefined,
    citizenshipCountry: caseData.citizenshipCountry as string | null | undefined,
    consular,
  });
  if (!caution) return null;
  const about = who ?? whoseOf(caseData).who;
  return (
    <div role="note" aria-label="Travel restrictions" className={cn("flex gap-3 border-2 border-data-warn-ink bg-data-warn/10 p-4 text-base", className)}>
      <WarningIcon className="mt-0.5 size-5 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <div className="min-w-0 space-y-2">
        <p className="font-semibold">
          <KeepWhole>{`This may apply to ${about}: ${caution.listed}`}</KeepWhole>
        </p>{" "}
        <p className="text-muted-foreground">{READ_FROM[caution.from]}</p>{" "}
        <p>
          <NewTabLink href={TRAVEL_BAN.url} className="min-h-11 font-semibold">
            {`${TRAVEL_BAN.name} on the Federal Register`}
          </NewTabLink>
        </p>
      </div>
    </div>
  );
}

/**
 * The same caution on the case manager's green card tab, about the person the case is for. It reads the country of birth
 * alone: the country of citizenship is kept for a person's own case, whose road says the caution itself, so a case that
 * holds one shows nothing here rather than a caution read from the wrong country.
 */
export function ClientTravelBanNote({ caseData }: { caseData: Record<string, unknown> }): ReactNode {
  const open = useQuery(api.myRoad.travelCautionOpen, {}) === true;
  if (!open || caseData.citizenshipCountry) return null;
  return <TravelBanNote caseData={caseData} who="the person this case is for" />;
}
