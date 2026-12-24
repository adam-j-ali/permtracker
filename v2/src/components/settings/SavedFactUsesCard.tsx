"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { SavedFactUse } from "@convex/lib/savedFactUses";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import { SAVED_FACT_WORDS } from "@/lib/savedFactUses";
import { captureError } from "@/lib/sentry";
import { SettingsCard } from "./SettingsCard";

/**
 * A switch for each new use of facts this account saved (convex/lib/savedFactUses.ts), the ones whose feature is on.
 * Nothing while there are none, or when they can't be read.
 */
export default function SavedFactUsesCard() {
  return (
    <ErrorBoundary fallback={<></>} onError={(error) => captureError(error, { operation: "SavedFactUsesCard" })}>
      <Uses />
    </ErrorBoundary>
  );
}

function Uses() {
  const { isSigningOut } = useAuthContext();
  const mine = useQuery(api.savedFactUses.mine, isSigningOut ? "skip" : {});
  const save = useMutation(api.savedFactUses.answer);
  const [busy, setBusy] = useState<SavedFactUse | null>(null);
  if (!mine || mine.length === 0) return null;

  const change = async (use: SavedFactUse, yes: boolean) => {
    setBusy(use);
    try {
      await save({ use, yes });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save the setting. Try again." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsCard title="How we use details you saved" picture="safe">
      <ul className="space-y-1">
        {mine.map(({ use, on }) => (
          <li key={use}>
            {" "}
            <Label htmlFor={`saved-fact-${use}`} className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-sm font-medium text-foreground">
              <span>{keepWhole(SAVED_FACT_WORDS[use].setting)}</span>{" "}
              <Switch id={`saved-fact-${use}`} checked={on} disabled={busy !== null} onCheckedChange={(checked) => void change(use, checked)} />
            </Label>{" "}
          </li>
        ))}
      </ul>
    </SettingsCard>
  );
}
