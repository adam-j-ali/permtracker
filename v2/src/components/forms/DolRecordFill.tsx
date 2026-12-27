"use client";

import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { dolCarriedFields, fillsFromDol, type DolCarried, type DolCarriedFields } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/** Puts one of DOL's facts in its box: a day or a name as text, a wage as a number. */
export type FillField = (field: keyof DolCarriedFields, value: string | number) => void;

export interface DolRecordReading {
  busy: boolean;
  said: string | null;
  fill: (number: string) => Promise<void>;
}

const numberOnRecord = (typed: string | undefined) => (typed ? tidyCaseNumber(typed).toUpperCase() : "");

const NUMBERS: readonly string[] = ["caseNumber", "eta9089CaseNumber", "pwdCaseNumber"] satisfies (keyof DolCarriedFields)[];

/**
 * Fills the case's empty fields from DOL's public record of a number (/api/my-road/record, the record a person's own
 * road fills from: the employer, the job title, the filing day, the decision and its day, a wage request's level and
 * wage). Nothing typed is overwritten; the form's own rules run on each field as if it were typed.
 */
export function useDolRecordFill(values: Readonly<Record<string, unknown>>, onFill: FillField): DolRecordReading {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  // What's typed while the record is being read counts as typed.
  const held = useRef(values);
  useEffect(() => {
    held.current = values;
  });

  async function fill(number: string) {
    setBusy(true);
    setSaid(null);
    try {
      const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(numberOnRecord(number))}`);
      if (!r.ok) throw new Error(`record ${r.status}`);
      const { record, fromDol } = (await r.json()) as { record: DolCarried; fromDol: boolean };
      const empty = (field: string) => [undefined, null, ""].includes(held.current[field] as string | null | undefined);
      const found = Object.entries(dolCarriedFields(record)).filter(([field, value]) => !NUMBERS.includes(field) && value !== undefined && empty(field));
      for (const [field, value] of found) onFill(field as keyof DolCarriedFields, value as string | number);
      const n = found.length;
      setSaid(
        !fromDol
          ? `DOL hasn't listed this number yet${n > 0 ? ", so its filing day comes from the number itself" : ""}.`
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

  return { busy, said, fill };
}

/** Beside a PERM case, wage request, LCA, H-2 or CW-1 number: the button that reads DOL's record of it, and what it found. */
export function DolRecordRow({ number, reading }: { number: string | undefined; reading: DolRecordReading }) {
  if (!number || !fillsFromDol(numberOnRecord(number))) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <Button type="button" variant="outline" className="min-h-11" onClick={() => void reading.fill(number)} disabled={reading.busy}>
        {reading.busy ? "Reading DOL's record" : "Fill in from DOL's record"}
      </Button>{" "}
      {reading.said ? (
        <p role="status" className="text-sm text-muted-foreground">
          {reading.said}
        </p>
      ) : null}
    </div>
  );
}

export function DolRecordFill({ number, values, onFill }: { number: string | undefined; values: Readonly<Record<string, unknown>>; onFill: FillField }) {
  return <DolRecordRow number={number} reading={useDolRecordFill(values, onFill)} />;
}
