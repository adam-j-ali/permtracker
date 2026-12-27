"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheckIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useCarriedDates } from "@/hooks/useCarriedDates";
import { usePutCarriedOnRoad } from "@/hooks/usePutCarriedOnRoad";
import { analytics } from "@/lib/analytics";
import { carriedHref, carriedSummary, forgetCarried, type CarriedDates } from "@/lib/carriedCase";

const opened = () => analytics.capture("carried_case_card", { action: "open" });

/** Someone waiting on their own case: the dates go on it, and the recruitment guide opens for the days they know. */
function PutOnMyCase({ dates, onRefused }: { dates: CarriedDates; onRefused: (why: string | null) => void }) {
  const { ready, put } = usePutCarriedOnRoad();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      loading={busy}
      disabled={!ready}
      onClick={async () => {
        opened();
        setBusy(true);
        onRefused(null);
        const why = await put(dates);
        setBusy(false);
        onRefused(why);
      }}
    >
      Put them on my case
    </Button>
  );
}

/**
 * Dates someone brought from the public deadline calculator and hasn't put on
 * a case yet (src/lib/carriedCase.ts): an existing account that signed up
 * again, a sign-in that started elsewhere. Someone waiting on their own case
 * finds it above "Add a case" too, where a sign-in lands. Hidden while the setup
 * wizard is open: a case manager's first case takes the dates itself, and the
 * waiting side's asks for a number first.
 */
export function CarriedCaseCard() {
  const { dates } = useCarriedDates();
  const onboarding = useOnboardingOptional();
  const waiting = onboarding?.side === "waiting";
  const [refused, setRefused] = useState<string | null>(null);
  if (!dates || onboarding?.showWizard) return null;
  const summary = carriedSummary(dates);
  return (
    <section
      aria-labelledby="carried-case-heading"
      className="flex flex-col gap-4 border-2 border-border bg-tint p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex items-start gap-3">
        <CalendarCheckIcon className="mt-0.5 size-6 shrink-0 text-primary-text" aria-hidden="true" />{" "}
        <div>
          <h2 id="carried-case-heading" className="font-heading text-lg font-bold leading-tight">
            Your dates from the deadline calculator
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            {summary.charAt(0).toUpperCase() + summary.slice(1)}. {waiting ? "Put them on your case, then say which step each day was." : "Add them as a case and the reminders start."}
          </p>{" "}
          <p role="status" className={refused ? "mt-2 text-sm font-semibold text-data-warn-ink" : "sr-only"}>
            {refused ?? ""}
          </p>
        </div>
      </div>{" "}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        {waiting ? (
          <PutOnMyCase dates={dates} onRefused={setRefused} />
        ) : (
          <Button asChild>
            <Link href={carriedHref("/cases/new", dates)} onClick={opened}>
              Add as a case
            </Link>
          </Button>
        )}{" "}
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            forgetCarried();
            analytics.capture("carried_case_card", { action: "dismiss" });
          }}
        >
          Discard
        </Button>
      </div>
    </section>
  );
}
