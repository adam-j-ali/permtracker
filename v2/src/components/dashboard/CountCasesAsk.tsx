"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useAskTurn } from "@/hooks/useAskTurn";
import { analytics } from "@/lib/analytics";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";

/**
 * The dashboard asks an account with a saved case, once, whether its cases may count in the public wait times
 * (convex/users.ts, countCasesAsk). The switch stays off until the person says yes, as the Privacy Policy promises and
 * USCIS's attestation requires (active consent for any disclosure, de-identified data included); the card says what's
 * shared, what isn't, and what it means for a relative. Not now is never asked again; Settings keeps the switch.
 */
export function CountCasesAsk() {
  const ask = useQuery(api.users.countCasesAsk);
  const answerAsk = useMutation(api.users.answerCountCasesAsk);
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);

  const { marker, mine } = useAskTurn(ask === true);

  if (ask !== true) return null;

  const answer = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      await answerAsk({ yes });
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
          className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t-2 border-border pt-4 text-sm"
        >
          <UsersThreeIcon className="size-5 shrink-0 text-primary-text" aria-hidden="true" weight="bold" />{" "}
          <h2 id="count-cases-ask-heading" className="font-semibold">
            Count your cases in the public wait times?
          </h2>{" "}
          <span className="text-muted-foreground">
            Counts across many cases only, never yours on its own; a relative&apos;s or a client&apos;s case only with their okay.{" "}
            <Link href="/privacy#counted-cases" className="link">
              How
            </Link>
          </span>{" "}
          <span className="flex items-center gap-2">
            <Button type="button" size="sm" onClick={() => answer(true)} disabled={busy !== null} aria-busy={busy === "yes"}>
              Count them
            </Button>{" "}
            <Button type="button" size="sm" variant="ghost" onClick={() => answer(false)} disabled={busy !== null} aria-busy={busy === "no"}>
              Not now
            </Button>
          </span>
        </section>
      ) : null}
    </>
  );
}
