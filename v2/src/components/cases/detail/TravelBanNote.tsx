"use client";

import type { ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { greenCardPathOf, type GreenCardFields } from "@convex/lib/perm/greenCard";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { whoseOf } from "@/lib/myCase/road";
import { TRAVEL_BAN, travelBanCaution } from "@/lib/travelBan";
import { cn } from "@/lib/utils";

/**
 * A caution, never advice, beside the facts a case finishing abroad is read by: when its country of birth is one the
 * travel proclamation lists (src/lib/travelBan.ts), it may apply, with the proclamation one tap away. A case stores no
 * nationality, so the line says the country of birth is what it read. Nothing for an adjustment, an undecided path or
 * a country not listed.
 */
export function TravelBanNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const consular = greenCardPathOf(caseData as GreenCardFields) === "consular";
  const caution = travelBanCaution({ countryOfBirth: caseData.countryOfBirth as string | null | undefined, consular });
  if (!caution) return null;
  const w = whoseOf(caseData);
  return (
    <div role="note" aria-label="Travel restrictions" className={cn("flex gap-3 border-2 border-data-warn-ink bg-data-warn/10 p-4 text-base", className)}>
      <WarningIcon className="mt-0.5 size-5 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <div className="min-w-0 space-y-2">
        <p className="font-semibold">
          <KeepWhole>{`This may apply to ${w.who}: ${caution.listed}`}</KeepWhole>
        </p>{" "}
        <p className="text-muted-foreground">
          {`We read it from the country of birth on this case. The proclamation turns on nationality, and it lists exceptions, such as a dual national traveling on another country's passport.`}
        </p>{" "}
        <p>
          <NewTabLink href={TRAVEL_BAN.url} className="min-h-11 font-semibold">
            {`${TRAVEL_BAN.name} on the Federal Register`}
          </NewTabLink>
        </p>
      </div>
    </div>
  );
}
