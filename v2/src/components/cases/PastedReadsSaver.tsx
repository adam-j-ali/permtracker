"use client";

/**
 * The account reader's Save to my case, finished in the app: what the person pasted on the public reader waits in this
 * tab (lib/uscis/pastedCarry.ts) until they say yes here, signed in, so it comes through a sign-up, an emailed code or
 * a Google sign-in. usePasteSave says where each receipt goes, and the list after says it back.
 */
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";

import { api } from "@convex/_generated/api";
import { PasteResults, pasteHeading } from "@/components/cases/PasteResults";
import { noStep, usePasteSave } from "@/components/cases/usePasteSave";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { Button } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import type { PastedRead } from "@/lib/uscis/accountReader";
import { carriedPasted, carryPasted, dropPasted } from "@/lib/uscis/pastedCarry";
import { detailWords } from "@/lib/uscis/pastedDetails";
import { officeByCode, theOffice } from "@/lib/uscisOffices";
import { andWords } from "@convex/lib/format";

/** What a save does with the office a pasted I-485 receipt detail names, in words; null when it carries none. */
function officeLine(reads: readonly PastedRead[]): string | null {
  const place = reads.flatMap((r) => (r.form === "I-485" && r.office ? (officeByCode(r.office) ?? []) : []))[0];
  return place
    ? `Your USCIS account puts ${reads.length > 1 ? "an" : "your"} I-485 at ${theOffice(place)}. Saving fills in the field office on the case with that receipt, unless one is entered there.`
    : null;
}

export function PastedReadsSaver() {
  const showWizard = useOnboardingOptional()?.showWizard ?? false;
  const open = useQuery(api.uscisAccountReads.pasteSaveIsOpen);
  const [reads, setReads] = useState<PastedRead[]>([]);
  // Keep in this tab only what still has no case, so a reload asks about those alone.
  const save = usePasteSave((rows) => {
    const left = rows.filter((r) => r.caseId === null && !noStep(r.read)).map((r) => r.read);
    if (left.length > 0) carryPasted(left);
    else dropPasted();
  });
  const { rows, said, busy, waiting } = save;

  useEffect(() => setReads(carriedPasted()), []);

  // The setup wizard asks for a number itself; this waits under it.
  if (showWizard) return null;

  if (rows) {
    return (
      <section aria-labelledby="pasted-saved" className="mb-6 border-2 border-foreground bg-card p-5" aria-live="polite" data-private>
        <h2 id="pasted-saved" className="font-heading text-lg font-bold">
          {pasteHeading(rows)}
        </h2>{" "}
        {said ? <p role="alert" className="mt-2 border-l-4 border-data-warn pl-3 text-base">{said}</p> : null}{" "}
        <PasteResults save={save} />
      </section>
    );
  }

  if (reads.length === 0 || open !== true) return null;
  const updates = reads.reduce((n, r) => n + r.updates.length, 0);
  const receipts = `${reads.length} ${reads.length === 1 ? "receipt" : "receipts"}`;
  const office = officeLine(reads);
  const details = detailWords(reads);

  return (
    <section aria-labelledby="pasted-save" className="mb-6 border-2 border-border bg-card p-5 shadow-hard">
      <h2 id="pasted-save" className="font-heading text-lg font-bold">
        Save what you pasted to your case?
      </h2>{" "}
      {updates > 0 || (!office && details.length === 0) ? (
        <p className="mt-2 text-base text-soft">
          {`${updates} ${updates === 1 ? "update" : "updates"} from ${receipts}: each one's day, form and code, with the receipt number, saved to the case with that number, as if you had typed them in.${waiting ? " If none does yet, the receipt is added to your road." : ""}`}
        </p>
      ) : null}{" "}
      {office ? (
        <p className="mt-2 text-base text-soft" data-private>
          {keepWhole(office)}
        </p>
      ) : null}{" "}
      {details.length > 0 ? <p className="mt-2 text-base text-soft">{`${updates > 0 || office ? "Also saved" : "Saved"}: ${andWords(details)}.`}</p> : null}{" "}
      {said ? <p role="alert" className="mt-3 border-l-4 border-data-warn pl-3 text-base">{said}</p> : null}{" "}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={busy} loadingText="Saving..." onClick={() => void save.saveAllOf(reads)}>
          Save to my case
        </Button>{" "}
        <Button
          variant="outline"
          onClick={() => {
            dropPasted();
            setReads([]);
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}
