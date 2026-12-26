"use client";

/**
 * Settings' switch: count this account's cases in the public figures. On, each saved case's counted facts
 * (convex/lib/countedFacts.ts) go toward the waits the public pages show, and no case is ever listed. Off, they leave at
 * the next build, within the hour. An account from before the policy named those facts reads off until it says yes. The
 * Privacy Policy says the same, under "Your Cases in the Public Figures".
 */

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { PUBLIC_FIGURES_VERSION } from "@convex/lib/policyConsent";
import { Switch } from "@/components/ui/switch";
import { SettingsCard, SettingsCardSkeleton } from "./SettingsCard";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import { KeepWhole } from "@/components/ui/keep-whole";

export default function CountCasesToggle() {
  const { isSigningOut } = useAuthContext();
  const [isUpdating, setIsUpdating] = useState(false);
  const counting = useQuery(api.users.caseCounting, isSigningOut ? "skip" : undefined);
  const setCountCaseDates = useMutation(api.users.setCountCaseDates);

  const handleToggle = async (checked: boolean) => {
    setIsUpdating(true);
    try {
      await setCountCaseDates({ on: checked, version: PUBLIC_FIGURES_VERSION });
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save the setting. Try again." });
    } finally {
      setIsUpdating(false);
    }
  };

  if (counting === undefined) {
    return (
      <SettingsCardSkeleton>
        <Skeleton variant="line" className="h-6 w-1/3" />
        <Skeleton variant="line" className="h-4 w-2/3" />
      </SettingsCardSkeleton>
    );
  }

  return (
    <SettingsCard title="Public wait times">
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <Label htmlFor="count-cases-toggle" className="text-sm font-medium text-foreground">
            Count my cases in the public figures
          </Label>
          <p id="count-cases-description" className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {"The steps, dates, country and office on your cases count toward the wait times on our public pages. No name, " +
                "employer, job or case number is shared, and no case is ever shown on its own. Switch it off and they leave " +
                "the figures within the hour."}
            </KeepWhole>{" "}
            <Link href="/privacy#counted-cases" className="link">
              How it&apos;s handled
            </Link>
          </p>
        </div>
        <Switch
          id="count-cases-toggle"
          checked={counting?.on === true}
          onCheckedChange={handleToggle}
          disabled={isUpdating || !counting}
          aria-describedby="count-cases-description"
        />
      </div>
    </SettingsCard>
  );
}
