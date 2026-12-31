"use client";

/**
 * "How did you hear about us?", asked once of a new account after its first case is saved: one tap answers, one tap
 * skips, and either is final (convex/foundUs.ts). Never where analytics is off.
 */
import { useState, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import { HEARD_CHOICES, isNewAccount, type Heard } from "@convex/lib/visit";
import { useFirstQuery } from "@/components/app/FirstReads";
import { showsAudienceBanner } from "@/components/layout/AudienceBanner";
import { Button } from "@/components/ui/button";
import { useAskTurn } from "@/hooks/useAskTurn";
import { analyticsOffHere } from "@/lib/analytics";
import { handleOperationError } from "@/lib/errors";
import { holdsNoCase } from "@/lib/holdsNoCase";
import { VISIT_LINKS_ON } from "@/lib/visitLinks";

const unchanging = () => () => {};

export function HeardAboutUs({ linksOn = VISIT_LINKS_ON }: { linksOn?: boolean }) {
  const profile = useFirstQuery(api.users.currentUserProfile);
  const summary = useFirstQuery(api.dashboard.getSummary);
  // This browser's own switch, which the server can't read: the first drawing takes it as on.
  const offHere = useSyncExternalStore(unchanging, analyticsOffHere, () => false);
  const answer = useMutation(api.foundUs.answerHeard);
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const ask =
    linksOn &&
    !!profile &&
    profile.analyticsOff !== true &&
    !profile.foundUs?.heard &&
    isNewAccount(profile.createdAt, now) &&
    summary !== undefined &&
    !holdsNoCase(summary) &&
    !offHere;
  const { marker, mine, untold } = useAskTurn(ask);

  if (!ask) return null;

  const choose = async (heard: Heard) => {
    setBusy(true);
    try {
      await answer({ heard });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save your answer. Try again." });
      setBusy(false);
    }
  };

  return (
    <>
      <span ref={marker} hidden />
      {/* The banner that names the sides takes the page's turn first, so this one isn't drawn under it. */}
      {mine || (untold && !showsAudienceBanner(profile)) ? (
        <section aria-labelledby="heard-about-us-heading" className="flex flex-col gap-3 border-t-2 border-border pt-4 text-base">
          <h2 id="heard-about-us-heading" className="font-semibold">
            How did you hear about us?
          </h2>{" "}
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(HEARD_CHOICES) as (keyof typeof HEARD_CHOICES)[]).map((key) => (
              <Button key={key} type="button" size="sm" variant="outline" onClick={() => choose(key)} disabled={busy}>
                {HEARD_CHOICES[key]}
              </Button>
            ))}{" "}
            <Button type="button" size="sm" variant="ghost" onClick={() => choose("skipped")} disabled={busy}>
              Skip
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}
