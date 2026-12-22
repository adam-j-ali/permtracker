"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { useHasRequestArrays } from "@/components/forms/CaseFormContext";
import { addDaysToISOSafe } from "@convex/lib/dateValidation";
import { RequestEntryList } from "./RequestEntryList";

/** What the list's heading and its empty date box call each form. */
const RFE_LIST_WORDS = {
  "I-485": { on: "the I-485", first: "Enter the I-485 filing date first" },
  "I-765": { on: "the work permit (I-765)", first: "Enter the work permit filing date first" },
  "I-131": { on: "the travel document (I-131)", first: "Enter the travel document filing date first" },
  "I-129": { on: "the petition (I-129)", first: "Enter the petition's filing date first" },
  "I-130": { on: "the I-130", first: "Enter the I-130 filing date first" },
  // No case keeps the I-129F's own days, so nothing waits for one.
  "I-129F": { on: "the fiancé(e) petition (I-129F)", first: null },
} as const;

/**
 * One form's requests for evidence (rfeForms.ts): received the day after that form's filing at the earliest, and not
 * before that filing is entered; due on the day the notice prints. The list holds its own form's entries only, and the
 * I-140's stay as they are in the I-140 section. Drawn outside the case form (the section's own tests) it has no
 * entries to hold, so it isn't drawn.
 */
export function FormRfes({ form, filed, on }: { form: keyof typeof RFE_LIST_WORDS; filed: string | undefined; /** The form's own name where it differs, a CW-1 petition's I-129CW. */ on?: string }) {
  if (!useHasRequestArrays()) return null;
  const words = RFE_LIST_WORDS[form];
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold">{keepWhole(`Request for Evidence (RFE) on ${on ?? words.on}`)}</h3>
      <RequestEntryList
        kind="rfe"
        form={form}
        minReceivedDate={addDaysToISOSafe(filed, 1) ?? undefined}
        receivedDisabled={filed || words.first === null ? undefined : { disabled: true, reason: words.first }}
        quietWhenEmpty={form !== "I-485" && form !== "I-130"}
      />
    </div>
  );
}
