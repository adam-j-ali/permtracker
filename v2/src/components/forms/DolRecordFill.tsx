"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { dolCarriedFields, fillsFromDol, type DolCarried } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/**
 * Beside a PERM case, wage request, LCA, H-2 or CW-1 number in the case form: fills the case's empty fields from DOL's public record
 * (/api/my-road/record, the record a person's own road fills from: the employer, the job title, the filing day, the
 * decision and its day, a wage request's level and wage). Nothing typed is overwritten; the form's own rules run on
 * each field as if it were typed.
 */
export function DolRecordFill({
  number,
  values,
  onFill,
}: {
  number: string | undefined;
  values: Readonly<Record<string, unknown>>;
  onFill: (field: string, value: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const tidy = number ? tidyCaseNumber(number).toUpperCase() : "";
  if (!fillsFromDol(tidy)) return null;

  async function fill() {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(tidy)}`);
      if (!r.ok) throw new Error(`record ${r.status}`);
      const got = (await r.json()) as { record: DolCarried; fromDol: boolean };
      let n = 0;
      for (const [field, v] of Object.entries(dolCarriedFields(got.record))) {
        if (field === "caseNumber" || field === "eta9089CaseNumber" || field === "pwdCaseNumber" || v === undefined || v === null) continue;
        const held = values[field];
        if (held !== undefined && held !== null && held !== "") continue;
        onFill(field, String(v));
        n += 1;
      }
      setSaid(
        !got.fromDol
          ? "DOL hasn't listed this number yet. Its filing day comes from the number itself once DOL does."
          : n > 0
            ? `Filled in ${n} ${n === 1 ? "field" : "fields"} from DOL's record. Check them before you save.`
            : "Everything DOL's record holds for this number is already in the form.",
      );
    } catch {
      setSaid("DOL's record couldn't be read just now. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button type="button" variant="outline" className="min-h-11" onClick={() => void fill()} disabled={busy}>
        {busy ? "Reading DOL's record" : "Fill in from DOL's record"}
      </Button>{" "}
      {said ? (
        <p role="status" className="text-sm text-muted-foreground">
          {said}
        </p>
      ) : null}
    </div>
  );
}
