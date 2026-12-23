"use client";

/**
 * DOL's filing day for a saved PERM, offered when the case holds the day after it (src/lib/cases/dolFilingDay.ts).
 * Nothing changes until the person presses the button, and the save is the case's own update, so its date rules, its
 * step and its calendar follow, and every deadline and the priority date are worked out from the new day.
 */

import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate } from "@convex/lib/months";
import { Button } from "@/components/ui/button";
import { NoteBanner } from "@/components/ui/note";
import { dolDayBefore } from "@/lib/cases/dolFilingDay";
import type { DolCarried } from "@/lib/dolCarried";
import { handleOperationError } from "@/lib/errors";
import { toast } from "@/lib/toast";

export function FilingDayOffer({ caseId, caseNumber, saved }: { caseId: Id<"cases">; caseNumber: string; saved: string }) {
  const update = useMutation(api.cases.update);
  const [got, setGot] = useState<{ record: DolCarried; fromDol: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`/api/my-road/record?case=${encodeURIComponent(caseNumber)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (live) setGot(body as { record: DolCarried; fromDol: boolean } | null);
      })
      .catch(() => {
        // DOL's record couldn't be read: there's nothing to offer this time.
      });
    return () => {
      live = false;
    };
  }, [caseNumber]);

  const dol = got?.record.caseNumber === caseNumber ? dolDayBefore(saved, got) : null;
  if (!dol) return null;

  const accept = async () => {
    setBusy(true);
    try {
      await update({ id: caseId, eta9089FilingDate: dol });
      toast.success(`Filing day set to ${longDate(dol)}`);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that day. It may not fit another date on this case: check them, then try again." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="DOL's filing day differs">
      <NoteBanner>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p>
            DOL&apos;s record has this PERM filed on {longDate(dol)}, the day before the date saved here.
          </p>{" "}
          <Button type="button" className="min-h-11" onClick={accept} disabled={busy}>
            {busy ? "Saving…" : "Use DOL's day"}
          </Button>
        </div>
      </NoteBanner>
    </section>
  );
}
