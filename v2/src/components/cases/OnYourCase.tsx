"use client";

import { useId, type ReactNode } from "react";

import { Button } from "@/components/ui/button";

/**
 * The first question about a spouse's or child's case, wherever one is added: whether they're on this petition, with no
 * PERM or I-140 of their own, or have a case of their own, whose kind its page then asks (GoalAsk). Never assumed.
 */
export function OnYourCase({
  role,
  busy,
  onPick,
  onBack,
}: {
  role: "spouse" | "child";
  /** Whether the case is being made. */
  busy: boolean;
  onPick: (onThisPetition: boolean) => void;
  onBack: () => void;
}): ReactNode {
  const helpId = useId();
  const who = role === "spouse" ? "your spouse" : "your child";
  return (
    <fieldset className="space-y-3" aria-describedby={helpId}>
      <legend className="font-heading text-lg font-bold">{`Is ${who} on your case?`}</legend>
      <p id={helpId} className="text-base text-muted-foreground">
        {`On your case, ${who} gets a green card through your petition, with your category and priority date. With a case of their own, you choose what kind of case next.`}
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <Button className="min-h-11" onClick={() => onPick(true)} disabled={busy} loading={busy}>
          On my case
        </Button>
        <Button variant="outline" className="min-h-11" onClick={() => onPick(false)} disabled={busy}>
          A case of their own
        </Button>
      </div>
      <Button variant="ghost" className="min-h-11 px-0 underline" onClick={onBack} disabled={busy}>
        Back
      </Button>
    </fieldset>
  );
}
