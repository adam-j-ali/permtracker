"use client";

// `convex/react` is a CLIENT-ONLY module: its hooks reach `React.createContext`,
// which exists only in React's client build. Declared here rather
// than inherited from whichever importer happened to cross a boundary first.
// Without it this module works until the chunk graph shifts, then fails with
// `TypeError: (0 , d.createContext) is not a function` naming webpack bootstrap
// and no source file. See components/layout/Footer.tsx.

/**
 * DeadlineEnforcementToggle Component
 *
 * Settings toggle for enabling/disabling automatic deadline enforcement, off unless the person turns it on (owner,
 * Dec 1 2026). On, cases the expired wage determination ends are closed each morning and when the dashboard opens;
 * off, such a case stays open and says it can be closed (ClosureHint, deadlineEnforcement.noteClosableCases).
 *
 * @see /convex/deadlineEnforcement.ts - Backend enforcement logic
 * @see /perm_flow.md - Business rules for deadline enforcement
 */

"use client";

import { useQuery, useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
import { SettingsCard, SettingsCardSkeleton } from "./SettingsCard";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { analytics } from "@/lib/analytics";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import { Skeleton } from "@/components/ui/skeleton";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

export default function DeadlineEnforcementToggle() {
  const { isSigningOut } = useAuthContext();
  const [isUpdating, setIsUpdating] = useState(false);

  // Get current user profile for enforcement setting
  const profile = useQuery(
    api.users.currentUserProfile,
    isSigningOut ? "skip" : undefined
  );

  // Mutation to update the setting
  const updateProfile = useMutation(api.users.updateUserProfile);

  const isEnabled = profile?.autoDeadlineEnforcementEnabled ?? false;

  const handleToggle = async (checked: boolean) => {
    setIsUpdating(true);
    try {
      await updateProfile({
        autoDeadlineEnforcementEnabled: checked,
      });
      analytics.capture("deadline_enforcement_toggled", { enabled: checked });
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t save the deadline enforcement setting. Try again.",
      });
    } finally {
      setIsUpdating(false);
    }
  };

  // Show loading state while profile loads
  if (profile === undefined) {
    return (
      <SettingsCardSkeleton>
        <Skeleton variant="line" className="h-6 w-1/3" />
        <Skeleton variant="line" className="h-4 w-2/3" />
      </SettingsCardSkeleton>
    );
  }

  return (
    <SettingsCard
      picture="date"
      title="Deadline enforcement"
      description="Close cases on their own when a deadline that ends them has passed."
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <Label id={switchLabelId("deadline-enforcement-toggle")} htmlFor="deadline-enforcement-toggle" className="text-sm font-medium text-foreground">
            Auto-close cases with expired deadlines
          </Label>
          <SwitchNote id="deadline-enforcement-toggle" className="mt-1">
            {isEnabled
              ? "On. Cases are checked each morning and when you open the dashboard."
              : "Off. Cases stay open, and a case whose wage determination expired says it can be closed."}
          </SwitchNote>
        </div>
        <Switch
          id="deadline-enforcement-toggle"
          checked={isEnabled}
          onCheckedChange={handleToggle}
          disabled={isUpdating}
          {...switchNaming("deadline-enforcement-toggle")}
          aria-describedby={`${switchNaming("deadline-enforcement-toggle")["aria-describedby"]} enforcement-description`}
        />
      </div>

      <ol aria-label="How a case closes" className="grid grid-cols-1 gap-2 sm:grid-cols-3 [&>*]:min-w-0">
        {[
          { title: "Wage determination", note: "Set by DOL, with an expiry day", fill: "bg-[var(--stage-pwd)]" },
          { title: "It expires", note: "Before the ETA 9089 is filed", fill: "bg-data-bad" },
          { title: isEnabled ? "The case closes" : "The case stays open", note: isEnabled ? "On its own, with a notification" : "It says it can be closed", fill: isEnabled ? "bg-[var(--stage-closed)]" : "bg-data-warn" },
        ].map((s) => (
          <li key={s.title} className="border-2 border-foreground bg-card">
            <span aria-hidden="true" className={`block h-2.5 border-b-2 border-foreground ${s.fill}`} />
            <span className="block p-3">
              <span className="block text-base font-bold">{s.title}</span>{" "}
              <span className="block text-sm text-muted-foreground">{keepWhole(s.note)}</span>
            </span>
          </li>
        ))}
      </ol>

      <div id="enforcement-description" className="text-sm text-muted-foreground">
        <p className="font-medium text-foreground">What it does</p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>A case closes when its wage determination expires before the ETA 9089 is filed, unless recruitment began while it was valid</li>{" "}
          <li><KeepWhole>{"It also closes when recruitment, the ETA 9089 or the I-140 misses its last day and the wage determination has expired too, so nothing can start again"}</KeepWhole></li>{" "}
          <li>You&apos;ll see a notification when a case closes this way</li>{" "}
          <li>You can still open a closed case, and reopen it from its page</li>
        </ul>
      </div>
    </SettingsCard>
  );
}
