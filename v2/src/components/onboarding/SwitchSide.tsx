"use client";

import { useState } from "react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import { MANAGING_ROLE, OWN_CASE_ROLE, type Side } from "@/lib/audience";
import { handleOperationError } from "@/lib/errors";
import { retryBriefly } from "@/lib/onboarding/retryBriefly";

/** What each side's first screen offers: one tap to the other side, for a way in that guessed wrong. */
const OTHER: Record<Side, { to: Side; says: string }> = {
  waiting: { to: "managing", says: "I manage other people's cases" },
  managing: { to: "waiting", says: "I'm waiting on my own green card" },
};

export function SwitchSide({ side }: { side: Side }) {
  const saveRole = useMutation(api.onboarding.saveOnboardingRole);
  const [saving, setSaving] = useState(false);
  const { to, says } = OTHER[side];
  return (
    <button
      type="button"
      disabled={saving}
      onClick={async () => {
        setSaving(true);
        try {
          await retryBriefly(() => saveRole({ role: to === "waiting" ? OWN_CASE_ROLE : MANAGING_ROLE }));
        } catch (error) {
          handleOperationError(error, { userMessage: "Couldn’t save your answer. Try again." });
        } finally {
          setSaving(false);
        }
      }}
      className="mt-3 inline-flex min-h-11 w-fit items-center text-base text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:cursor-wait"
    >
      {says}
    </button>
  );
}
