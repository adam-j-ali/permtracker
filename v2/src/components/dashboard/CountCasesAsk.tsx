"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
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

  return (
    <section
      aria-labelledby="count-cases-ask-heading"
      className="flex flex-col gap-4 border-2 border-border bg-tint p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      <div className="flex items-start gap-3">
        <UsersThreeIcon className="mt-0.5 size-6 shrink-0 text-primary-text" aria-hidden="true" weight="bold" />{" "}
        <div>
          <h2 id="count-cases-ask-heading" className="font-heading text-lg font-bold leading-tight">
            Count your cases in the public wait times?
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {"Your cases' dates make the waits on our public pages more accurate for everyone at the same step. " +
                "We only publish counts and times across many cases, never your case, name, employer or case number. " +
                "A family-based case can hold a relative's dates, and a client's case is the client's, so count those " +
                "only with their agreement. " +
                "You can change this any time in Settings."}
            </KeepWhole>{" "}
            <Link href="/privacy#counted-cases" className="link">
              How it&apos;s handled
            </Link>
          </p>
        </div>
      </div>{" "}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Button type="button" onClick={() => answer(true)} disabled={busy !== null} aria-busy={busy === "yes"}>
          Yes, count my cases
        </Button>{" "}
        <Button type="button" variant="ghost" onClick={() => answer(false)} disabled={busy !== null} aria-busy={busy === "no"}>
          Not now
        </Button>
      </div>
    </section>
  );
}
