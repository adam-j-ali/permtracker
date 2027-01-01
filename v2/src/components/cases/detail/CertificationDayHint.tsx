"use client";

/**
 * DOL's certification day beside a different one saved on the case, with the choice. The I-140 has to be filed while
 * the certification is valid, and that runs from DOL's day, so a saved day that's later shows a last day after the
 * real one. DOL's comes from its quarterly file (convex/certificationFromDol.ts); nothing is changed until the person
 * picks, and keeping their own is asked once.
 */

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate } from "@convex/lib/months";
import { CaveatBox } from "@/components/ui/note";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { handleOperationError } from "@/lib/errors";
import { calculateI140FilingDeadline } from "@/lib/perm";
import { KeepWhole } from "@/components/ui/keep-whole";

export function CertificationDayHint({ caseId, saved, dol }: { caseId: Id<"cases">; saved?: string; dol?: string }) {
  const settle = useMutation(api.certificationFromDol.settleCertificationDay);
  const [busy, setBusy] = useState<"dol" | "own" | null>(null);
  if (!saved || !dol || saved === dol) return null;

  const pick = async (use: "dol" | "own") => {
    setBusy(use);
    try {
      const done = await settle({ id: caseId, use });
      if (done === "refused") toast.error("DOL's day doesn't fit another date on this case. Check the dates, then try again.");
      else toast.success(use === "dol" ? `Certification day set to ${longDate(dol)}` : `Kept ${longDate(saved)}`);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save that. Try again." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-label="DOL's certification day differs">
      <CaveatBox title={`DOL's record says this case was certified on ${longDate(dol)}`}>
        <p>
          <KeepWhole>
            {`This case has ${longDate(saved)}. The I-140 has to be filed while the certification is valid: by ${longDate(calculateI140FilingDeadline(dol))}, counting from DOL's day.`}
          </KeepWhole>
        </p>{" "}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" className="min-h-11" onClick={() => pick("dol")} disabled={busy !== null}>
            {busy === "dol" ? "Saving…" : `Use ${longDate(dol)}`}
          </Button>{" "}
          <Button type="button" variant="outline" className="min-h-11" onClick={() => pick("own")} disabled={busy !== null}>
            {busy === "own" ? "Saving…" : "Keep mine"}
          </Button>
        </div>
      </CaveatBox>
    </section>
  );
}
