"use client";

import { FormField } from "@/components/forms/FormField";
import { PETITION_KIND_HINTS, PETITION_KIND_LABEL, petitionKindChoices, type PetitionKind } from "@convex/lib/petitionKind";

import { SELECT_CLASS } from "./caseFieldRenderers";

/** Which kind of petition an EB-4's I-360 or an H-1B's I-129 is, from the kinds USCIS posts a time for (convex/lib/petitionKind.ts). */
export function PetitionKindField({
  of,
  value,
  error,
  onChange,
}: {
  of: PetitionKind["of"];
  value: string | undefined;
  error?: string;
  onChange: (value: string | undefined) => void;
}) {
  return (
    <FormField label={PETITION_KIND_LABEL} name="petitionKind" error={error} hint={`${PETITION_KIND_HINTS[of]} We use it only to show that time (optional).`}>
      <select id="petitionKind" name="petitionKind" value={value || ""} onChange={(e) => onChange(e.target.value || undefined)} className={SELECT_CLASS} aria-invalid={!!error} data-private>
        <option value="">Not set</option>
        {petitionKindChoices(of).map((k) => (
          <option key={k.value} value={k.value}>
            {k.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}
