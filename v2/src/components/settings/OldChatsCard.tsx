"use client";

/**
 * The chats an account had with the assistant, on a side that no longer has it (hasAssistant): its history panel is
 * gone with it, so this is where they're deleted. An account with no chats, or with the assistant, sees nothing.
 */

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { hasAssistant } from "@convex/lib/audience";
import { Button } from "@/components/ui/button";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { handleOperationError } from "@/lib/errors";
import { SettingsCard } from "./SettingsCard";

export function OldChatsCard() {
  const side = useOnboardingOptional()?.side ?? null;
  const without = side !== null && !hasAssistant(side);
  const chats = useQuery(api.conversations.list, without ? { most: 1 } : "skip");
  const deleteAll = useMutation(api.conversations.deleteAll);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!without || !chats?.length) return null;

  const run = async () => {
    setBusy(true);
    try {
      await deleteAll({});
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t delete your chats. Try again." });
    } finally {
      setBusy(false);
      setSure(false);
    }
  };

  return (
    <SettingsCard title="Your chats with the assistant" description="The assistant is for accounts that manage cases. The chats you had with it are still saved.">
      {sure ? (
        <div className="flex flex-wrap gap-3">
          <Button variant="destructive" disabled={busy} onClick={() => void run()}>
            {busy ? "Deleting…" : "Delete them for good"}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => setSure(false)}>
            Keep them
          </Button>
        </div>
      ) : (
        <Button variant="outline" onClick={() => setSure(true)}>
          Delete my chats
        </Button>
      )}
    </SettingsCard>
  );
}
