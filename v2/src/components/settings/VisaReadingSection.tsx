"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { AirplaneTiltIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { checkedLabel } from "@convex/lib/time";
import { Button } from "@/components/ui/button";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * The Chrome extension's reading of State's visa status page (convex/visaStatus.ts): shown once the person has turned
 * it on, with Turn off and a way to delete what it saved.
 */
export default function VisaReadingSection() {
  const reading = useQuery(api.visaStatus.readingMine, {});
  const turnOff = useMutation(api.visaStatus.turnOffMine);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!reading || (!reading.on && message === null)) return null;

  async function off(deleteSaved: boolean) {
    setBusy(true);
    try {
      setMessage((await turnOff({ deleteSaved })).message);
    } catch {
      setMessage("Something went wrong on our side. Try again in a minute.");
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="visa-reading-h" className="border-2 border-border bg-card p-5 sm:p-6">
      <h2 id="visa-reading-h" className={`flex items-center gap-2 ${CARD_TITLE}`}>
        <AirplaneTiltIcon aria-hidden="true" weight="bold" className="size-6 text-primary-text" /> Your visa status
      </h2>{" "}
      {reading.on ? (
        <>
          <p className="mt-2 text-base text-muted-foreground">
            {reading.consentedAt ? `On since ${checkedLabel(reading.consentedAt)}. ` : ""}When you check your status on
            State&apos;s page in that browser, the extension saves the result to your case.
          </p>{" "}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => void off(false)} disabled={busy} className="min-h-11">
              Turn off
            </Button>{" "}
            <Button type="button" variant="outline" onClick={() => void off(true)} disabled={busy} className="min-h-11">
              Turn off and delete what was saved
            </Button>
          </div>
        </>
      ) : null}{" "}
      {message ? (
        <p role="status" className="mt-3 text-base">
          {message}
        </p>
      ) : null}
    </section>
  );
}
