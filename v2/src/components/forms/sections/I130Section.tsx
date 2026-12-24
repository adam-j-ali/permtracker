"use client";

/**
 * The case form's I-130 section: a family-based case's petition, filed by the relative who is a US citizen or green
 * card holder.
 *
 * First the family category, which names the case's row in the family visa bulletin (an immediate relative has
 * none). Then the I-130's dates and receipt number. Its filing day is the priority date, by 8 CFR 204.1(b).
 *
 * Every rule here is read from convex/lib/perm/greenCard.ts: the categories, their labels and the field labels.
 */

import * as React from "react";

import { laterDecisionOffered } from "@convex/lib/laterDecisions";
import { FormField } from "@/components/forms/FormField";
import { keepWhole } from "@/components/ui/keep-whole";
import { useI140Section } from "@/components/forms/useCaseFormSection";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { cn } from "@/lib/utils";
import {
  FAMILY_CATEGORIES,
  FAMILY_CATEGORY_LABELS,
  GREEN_CARD_FIELD_LABELS,
  isFamilyCategory,
  rfeEntriesOn,
} from "@/lib/perm";
import { FormRfes } from "./FormRfes";
import { SELECT_CLASS, caseFieldRenderers } from "./caseFieldRenderers";

export interface I130SectionProps {
  /** Whether the case may keep the I-130's interview yet (convex/lib/stepDetails.ts). */
  detailsOpen?: boolean;
  values?: Partial<CaseFormData>;
  errors?: Record<string, string>;
  dateConstraints?: Record<string, DateConstraint>;
  onChange?: (field: keyof CaseFormData, value: string | number | boolean | undefined) => void;
  onDateChange?: (field: keyof CaseFormData, value: string) => void;
  onBlur?: (field: string, value: string | undefined) => void;
}

/** What the chosen category means for the wait, in one sentence. */
function categoryNote(category: CaseFormData["familyCategory"]): string {
  if (!category) return "The category decides which line of the family visa bulletin the case waits in.";
  if (category === "IR") {
    return "An immediate relative doesn't wait in the visa bulletin: a visa is available as soon as the I-130 is approved.";
  }
  return `The case waits in the ${category} line of the family visa bulletin, from the priority date.`;
}

export function I130Section({ detailsOpen = false, ...props }: I130SectionProps) {
  const section = useI140Section(props);
  const { values, errors, onChange } = section;
  const { dateField, receiptField } = caseFieldRenderers(section);

  return (
    <div className="space-y-6">
      <FormField
        label={GREEN_CARD_FIELD_LABELS.familyCategory}
        name="familyCategory"
        error={errors?.familyCategory}
        hint={keepWhole(categoryNote(values.familyCategory))}
      >
        <select
          id="familyCategory"
          name="familyCategory"
          value={values.familyCategory || ""}
          onChange={(e) => onChange("familyCategory", isFamilyCategory(e.target.value) ? e.target.value : undefined)}
          className={cn(SELECT_CLASS, errors?.familyCategory && "border-destructive")}
          aria-invalid={!!errors?.familyCategory}
        >
          <option value="">Not set</option>
          {FAMILY_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {FAMILY_CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
      </FormField>

      <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2">
        {dateField("i130FilingDate", "When USCIS received the I-130. This is the priority date.")}
        {dateField("i130ReceiptDate", "The date on the receipt notice (optional)")}
        {receiptField("i130ReceiptNumber")}
        {detailsOpen || values.i130InterviewDate ? dateField("i130InterviewDate", "Only if USCIS set one: the day on the interview notice") : null}
        {dateField("i130ApprovalDate", "The date on the approval notice")}
        {dateField("i130DenialDate", "Only if USCIS denied it: the date on the denial notice")}
        {laterDecisionOffered("petitionRevokedDate", values, "form") ? dateField("petitionRevokedDate", "Only if USCIS took the approval back: the date on the revocation notice") : null}
      </div>

      <FormRfes form="I-130" filed={values.i130FilingDate} />
      {/* Only a US citizen files for a fiancé(e), so only an immediate relative's case can have come from one. */}
      {values.familyCategory === "IR" || rfeEntriesOn(values.rfeEntries, "I-129F").length > 0 ? (
        <FormRfes form="I-129F" filed={undefined} />
      ) : null}
    </div>
  );
}
