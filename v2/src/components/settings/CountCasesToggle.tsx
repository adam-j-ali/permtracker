"use client";

/**
 * Settings' switch: count this account's cases in the public figures. On, each saved case's counted facts
 * (convex/lib/countedFacts.ts) go toward the waits the public pages show, and no case is ever listed. Off, they leave at
 * the next build, within the hour. An account from before the policy named those facts counts only the dates it agreed to
 * then, says so here, and adds the rest with one button. The Privacy Policy says the same, under "Your Cases in the Public
 * Figures".
 */

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { PUBLIC_FIGURES_VERSION } from "@convex/lib/policyConsent";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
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

  const datesOnly = counting?.on === true && counting.all === false;
  return (
    <SettingsCard title="Public wait times">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <Label id={switchLabelId("count-cases-toggle")} htmlFor="count-cases-toggle" className="text-sm font-medium text-foreground">
            Count my cases in the public figures
          </Label>
          <SwitchNote id="count-cases-toggle" className="mt-1">
            <KeepWhole>
              {(datesOnly
                ? "The days your steps were filed and decided, the I-140's category and premium processing count toward the wait " +
                  "times on our public pages. "
                : "The steps, dates, country and office on your cases count toward the wait times on our public pages. ") +
                "No name, employer, job or case number is shared, and no case is ever shown on its own. Switch it off and " +
                "they leave the figures within the hour."}
            </KeepWhole>{" "}
            <Link href="/privacy#counted-cases" className="link">
              How it&apos;s handled
            </Link>
          </SwitchNote>
        </div>
        <Switch
          id="count-cases-toggle"
          checked={counting?.on === true}
          onCheckedChange={handleToggle}
          disabled={isUpdating || !counting}
          {...switchNaming("count-cases-toggle")}
        />
      </div>
      {/* Under the row: beside the switch, its width pushed the switch off a 320-pixel screen. */}
      {datesOnly ? (
        <Button type="button" size="sm" variant="outline" onClick={() => handleToggle(true)} disabled={isUpdating}>
          Count the country and office too
        </Button>
      ) : null}
    </SettingsCard>
  );
}
