"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { SavedFactUse } from "@convex/lib/savedFactUses";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { keepWhole } from "@/components/ui/keep-whole";
import { useAskTurn } from "@/hooks/useAskTurn";
import { handleOperationError } from "@/lib/errors";
import { SAVED_FACT_WORDS } from "@/lib/savedFactUses";
import { captureError } from "@/lib/sentry";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/**
 * One short question inside a feature: may it use facts this account saved before the policy named that use
 * (convex/lib/savedFactUses.ts)? Only the first of `uses` still open is asked, a yes covers that one use, and either
 * answer ends it for good; Settings keeps the switch. Nothing for an account that agreed when it signed up, and nothing
 * when the read fails: the feature around it never waits for this. A page with several open asks them one at a time.
 */
export function SavedFactAsk({ uses, className }: { uses: readonly SavedFactUse[]; className?: string }) {
  return (
    <ErrorBoundary fallback={<></>} onError={(error) => captureError(error, { operation: "SavedFactAsk" })}>
      <Asked uses={uses} className={className} />
    </ErrorBoundary>
  );
}

function Asked({ uses, className }: { uses: readonly SavedFactUse[]; className?: string }) {
  const mine = useQuery(api.savedFactUses.mine, {});
  const use = uses.find((u) => mine?.some((m) => m.use === u && m.ask));
  return use ? <Question key={use} use={use} className={className} /> : null;
}

function Question({ use, className }: { use: SavedFactUse; className?: string }) {
  const id = useId();
  const save = useMutation(api.savedFactUses.answer);
  const [busy, setBusy] = useState<"yes" | "no" | null>(null);
  const words = SAVED_FACT_WORDS[use];
  const { marker, mine } = useAskTurn(true);

  const answer = async (yes: boolean) => {
    setBusy(yes ? "yes" : "no");
    try {
      await save({ use, yes });
      toast.success(yes ? "Turned on. You can change this in Settings." : "Left off. You can change this in Settings.");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save your answer. Try again." });
      setBusy(null);
    }
  };

  return (
    <>
      <span ref={marker} hidden />
      {mine ? (
        <div role="group" aria-labelledby={`${id}-q`} aria-describedby={`${id}-how`} className={cn("space-y-2 border-t-2 border-border pt-4", className)}>
          <p id={`${id}-q`} className="text-base font-semibold">
            {keepWhole(words.question)}
          </p>{" "}
          <p id={`${id}-how`} className="text-base text-muted-foreground">
            {keepWhole(words.how)}
          </p>{" "}
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" onClick={() => void answer(true)} disabled={busy !== null} aria-busy={busy === "yes"}>
              Yes
            </Button>{" "}
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void answer(false)} disabled={busy !== null} aria-busy={busy === "no"}>
              No thanks
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
