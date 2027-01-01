"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { PUBLIC_FIGURES_VERSION } from "@convex/lib/policyConsent";
import { Button } from "@/components/ui/button";
import { useAskTurn } from "@/hooks/useAskTurn";
import { analytics } from "@/lib/analytics";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";

/**
 * The dashboard asks an account from before the Privacy Policy named every counted fact, once, whether its cases may count
 * in the public wait times (convex/users.ts, countCasesAsk; convex/lib/countedFacts.ts). These facts count only
 * once it says yes, as the policy promises. The words are the ones the policy was approved with. No thanks is never asked
 * over; Settings keeps the switch.
 */
export function CountCasesAsk() {
  const facts = useQuery(api.users.caseCounting)?.facts === true;
  const ask = useQuery(api.users.countCasesAsk) === true && facts;
  const answerAsk = useMutation(api.users.answerCountCasesAsk);
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);

  const { marker, mine } = useAskTurn(ask);

  if (!ask) return null;

  const answer = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      await answerAsk({ yes, version: PUBLIC_FIGURES_VERSION });
      analytics.capture("count_cases_ask", { action: yes ? "yes" : "not_now" });
      if (yes) toast.success("Your cases now count in the public wait times. Thank you.");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save your answer. Try again." });
    } finally {
      setBusy(null);
    }
  };

  // One quiet line, never a banner: the switch also sits in Settings.
  return (
    <>
      <span ref={marker} hidden />
      {mine ? (
        <section
          aria-labelledby="count-cases-ask-heading"
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t-2 border-border pt-4 text-base"
        >
          <h2 id="count-cases-ask-heading" className="flex items-center gap-3 font-semibold">
            <UsersThreeIcon className="size-5 shrink-0 text-primary-text" aria-hidden="true" weight="bold" /> Count your cases in the wait times?
          </h2>{" "}
          <span className="text-muted-foreground">
            Your steps, dates, country and office make our wait times more accurate for people like you. Never a name, employer
            or case number. You can switch this off in Settings.{" "}
            <Link href="/privacy#counted-cases" className="link">
              What counts
            </Link>
          </span>{" "}
          <span className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={() => answer(true)} disabled={busy !== null} aria-busy={busy === "yes"}>
              Count them
            </Button>{" "}
            <Button type="button" size="sm" variant="ghost" onClick={() => answer(false)} disabled={busy !== null} aria-busy={busy === "no"}>
              No thanks
            </Button>
          </span>
        </section>
      ) : null}
    </>
  );
}
