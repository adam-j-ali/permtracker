"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { FilePlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useCarriedRecord } from "@/hooks/useCarriedDates";
import { analytics } from "@/lib/analytics";
import { forgetCarriedRecord } from "@/lib/carriedCase";
import { dolCarryHref, type DolCarried } from "@/lib/dolCarried";
import { toast } from "@/lib/toast";
import { RoadNumberForm } from "./RoadNumberForm";

/**
 * The case someone chose "Add to my cases" for and hasn't saved yet (src/lib/carriedCase.ts): setup was skipped,
 * closed or left before the form. It waits here until they save or drop it. Someone waiting on their own case adds
 * its number to their road; a case manager opens the form filled from DOL's record. Hidden while setup is open,
 * which starts its number box with it.
 */
export function CarriedRecordCard() {
  const record = useCarriedRecord();
  return record ? <Carried record={record} /> : null;
}

function Carried({ record }: { record: DolCarried }) {
  const onboarding = useOnboardingOptional();
  // A number already on one of their cases was saved another way: nothing to ask.
  const held = useQuery(api.cases.numbersHeld, {});
  const saved = Boolean(held?.includes(record.caseNumber));
  useEffect(() => {
    if (saved) forgetCarriedRecord(record.caseNumber);
  }, [saved, record]);
  const href = dolCarryHref(record);
  if (!href || held === undefined || saved || onboarding?.showWizard) return null;
  const waiting = onboarding?.side === "waiting";
  const about = [record.employer, record.title].filter(Boolean).join(", ");
  const drop = () => {
    forgetCarriedRecord();
    analytics.capture("carried_record_card", { action: "dismiss" });
  };
  return (
    <section aria-labelledby="carried-record-heading" className="border-2 border-border bg-tint p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <FilePlusIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div className="min-w-0">
          <h2 id="carried-record-heading" className="font-heading text-lg font-bold leading-tight">
            The case you chose to add
          </h2>{" "}
          <p data-private className="mt-1 break-words text-sm text-muted-foreground">
            {about ? `${record.caseNumber}: ${about}` : record.caseNumber}
          </p>
        </div>
      </div>{" "}
      {waiting ? (
        <RoadNumberForm
          key={record.caseNumber}
          initialNumber={record.caseNumber}
          initialForm={null}
          className="mt-4"
          onAdded={(message) => {
            toast.success(message);
            forgetCarriedRecord(record.caseNumber);
            analytics.capture("carried_record_card", { action: "add" });
          }}
        />
      ) : null}{" "}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {waiting ? null : (
          <Button asChild>
            <Link href={href} onClick={() => analytics.capture("carried_record_card", { action: "open" })}>
              Add as a case
            </Link>
          </Button>
        )}{" "}
        <Button type="button" variant="ghost" onClick={drop}>
          Discard
        </Button>
      </div>
    </section>
  );
}
