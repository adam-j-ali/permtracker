"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ListChecksIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { analytics } from "@/lib/analytics";
import { carriedList } from "@/lib/import/carriedList";

/**
 * A case list checked on the attorney page before signing up and not added yet (src/lib/import/carriedList.ts): it
 * waits here, for as long as this tab keeps it, until it's added or dropped. The cases page opens its import window.
 */
export function CarriedListCard() {
  const onboarding = useOnboardingOptional();
  const [count, setCount] = useState(0);
  useEffect(() => setCount(carriedList.read()?.valid.length ?? 0), []);
  if (!count || onboarding?.showWizard || onboarding?.side === "waiting") return null;
  return (
    <section aria-labelledby="carried-list-heading" className="border-2 border-border bg-tint p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <ListChecksIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div className="min-w-0">
          <h2 id="carried-list-heading" className="font-heading text-lg font-bold leading-tight">
            The case list you checked
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {`${count} ${count === 1 ? "case is" : "cases are"} waiting to be added.`}
          </p>
        </div>
      </div>{" "}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button asChild>
          <Link href="/cases" onClick={() => analytics.capture("carried_list_card", { action: "open" })}>
            Look over and add
          </Link>
        </Button>{" "}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            carriedList.drop();
            setCount(0);
            analytics.capture("carried_list_card", { action: "dismiss" });
          }}
        >
          Discard
        </Button>
      </div>
    </section>
  );
}
