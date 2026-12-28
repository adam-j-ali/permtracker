"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { ArrowsLeftRightIcon, UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useTeamPlace } from "@/hooks/useTeamPlace";
import { toast } from "@/lib/toast";

/**
 * Whose cases are open, for someone on a firm's team (convex/team.ts), on every page of the app: a colleague never
 * wonders whether a case they add joins the firm's or their own, and one press moves between the two.
 */
export function TeamStrip() {
  const place = useTeamPlace();
  const workOn = useMutation(api.team.workOn);
  const [busy, setBusy] = useState(false);
  if (!place) return null;

  const change = async () => {
    setBusy(true);
    try {
      await workOn({ team: !place.working });
    } catch {
      toast.error("Couldn't switch. Try again.");
    }
    setBusy(false);
  };

  return (
    <section aria-label="Whose cases are open" className="border-b-2 border-border bg-muted">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-8">
        <p className="flex min-w-0 items-center gap-2 text-base [overflow-wrap:anywhere]" aria-live="polite">
          <UsersThreeIcon aria-hidden="true" className="size-5 shrink-0" />{" "}
          <span className="min-w-0" data-private>
            {place.working ? `You're working on the cases of ${place.invitedBy}.` : "You're working on your own cases."}
          </span>
        </p>{" "}
        <Button type="button" variant="outline" size="sm" className="min-h-11" loading={busy} disabled={busy} onClick={() => void change()}>
          <ArrowsLeftRightIcon aria-hidden="true" />
          {place.working ? "Switch to your own" : "Switch to your team's"}
        </Button>
      </div>
    </section>
  );
}
