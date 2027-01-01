"use client";

import { PathIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useCarriedNumber } from "@/hooks/useCarriedDates";
import { analytics } from "@/lib/analytics";
import { carriedNumberNoun, forgetCarriedNumber } from "@/lib/carriedCase";
import { toast } from "@/lib/toast";
import { RoadNumberForm } from "./RoadNumberForm";

/**
 * The number someone looked up and chose "Save it to my road" for (src/lib/carriedCase.ts), waiting on the dashboard
 * of an account that already existed: signed in when they chose it, or signing in on the way. The road's own box
 * (RoadNumberForm, convex/myRoad.ts) holds it, so "Add to my road" adds it the way any number is added, and asks a
 * receipt's form when the lookup didn't know it. Hidden while the setup wizard is open, because setup's number box
 * takes the number itself.
 */
export function CarriedNumberCard() {
  const { carried, key } = useCarriedNumber();
  const showWizard = useOnboardingOptional()?.showWizard ?? false;
  if (!carried || showWizard) return null;
  return (
    <section aria-labelledby="carried-number-heading" className="border-2 border-border bg-tint p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <PathIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div className="min-w-0">
          <h2 id="carried-number-heading" className="font-heading text-lg font-bold leading-tight">
            <KeepWhole>{`The ${carriedNumberNoun(carried)} you looked up`}</KeepWhole>
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            Add the number to your road, and the right step fills in with the dates DOL or USCIS shows.
          </p>
        </div>
      </div>{" "}
      <RoadNumberForm
        key={key}
        initialNumber={carried.number}
        initialForm={carried.form ?? null}
        className="mt-4"
        onAdded={(message) => {
          toast.success(message);
          forgetCarriedNumber();
          analytics.capture("carried_number_card", { action: "add" });
        }}
      />{" "}
      <Button
        type="button"
        variant="ghost"
        className="mt-1"
        onClick={() => {
          forgetCarriedNumber();
          analytics.capture("carried_number_card", { action: "dismiss" });
        }}
      >
        Discard
      </Button>
    </section>
  );
}
