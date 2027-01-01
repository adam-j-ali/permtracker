"use client";

/**
 * ClosureHint
 *
 * Auto-close is each account's own setting, off unless the person turns it on in Settings (owner, Dec 1 2026). With it
 * off, an open case whose wage determination has expired is never closed by the app: its page says so, with one
 * click to close it or to turn auto-close on. The same morning run that would have closed it leaves one notice in the
 * app (deadlineEnforcement.noteClosableCases), never an email.
 */

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CaveatBox } from "@/components/ui/note";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { handleOperationError } from "@/lib/errors";
import { analytics } from "@/lib/analytics";
import {
  closureHint,
  closureReason,
  mapCaseToEnforcementData,
  type CaseDataForEnforcement,
} from "@convex/lib/deadlineEnforcementHelpers";

/**
 * Why this case can be closed, or null: an open, real case the app would close if auto-close were on. Nothing while
 * the profile loads, so the hint never flashes for an account that has auto-close on.
 */
export function caseClosureHint(
  caseData: CaseDataForEnforcement & { isSample?: boolean },
  profile: { autoDeadlineEnforcementEnabled?: boolean; timezone?: string } | null | undefined,
  own = false,
): string | null {
  if (!profile || caseData.isSample === true) return null;
  const violation = closureHint(
    mapCaseToEnforcementData(caseData as CaseDataForEnforcement & Record<string, unknown>),
    profile.autoDeadlineEnforcementEnabled === true,
    undefined,
    profile.timezone || undefined,
  );
  return violation ? closureReason(violation, caseData, own) : null;
}

/** `own` is the person's own case: they can close it, and their Settings holds no auto-close to turn off again. */
export function ClosureHint({ caseId, reason, own = false }: { caseId: Id<"cases">; reason: string; own?: boolean }) {
  const closeCase = useMutation(api.deadlineEnforcement.closeExpiredCase);
  const updateProfile = useMutation(api.users.updateUserProfile);
  const enforce = useMutation(api.deadlineEnforcement.checkAndEnforceDeadlines);
  const [busy, setBusy] = useState<"close" | "auto" | null>(null);

  const handleClose = async () => {
    setBusy("close");
    try {
      await closeCase({ caseId });
      toast.success("Case closed");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t close the case. Try again." });
    } finally {
      setBusy(null);
    }
  };

  const handleAutoClose = async () => {
    setBusy("auto");
    try {
      await updateProfile({ autoDeadlineEnforcementEnabled: true });
      analytics.capture("deadline_enforcement_toggled", { enabled: true, from: "case_hint" });
      // The same check the dashboard runs for an account with auto-close on, so this case closes now.
      const result = await enforce({});
      toast.success(
        result.casesClosed > 0
          ? `Auto-close is on. ${result.casesClosed} ${result.casesClosed === 1 ? "case" : "cases"} closed.`
          : "Auto-close is on.",
      );
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t turn on auto-close. Try again in Settings." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="This case can be closed">
      <CaveatBox title={own ? "The wage determination has ended" : "The wage determination has expired"}>
        <p>
          {reason} {own ? "If this case is over, you can close the case here." : "You can close this case now, or turn on auto-close so cases like this one close on their own."}
        </p>{" "}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" variant={own ? "outline" : "default"} className="min-h-11" onClick={handleClose} disabled={busy !== null}>
            {busy === "close" ? "Closing…" : "Close case"}
          </Button>{" "}
          {own ? null : (
            <Button type="button" variant="outline" className="min-h-11" onClick={handleAutoClose} disabled={busy !== null}>
              {busy === "auto" ? "Turning on…" : "Turn on auto-close"}
            </Button>
          )}
        </div>
      </CaveatBox>
    </section>
  );
}
