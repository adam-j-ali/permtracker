"use client";

/**
 * The date and number boxes the green card, I-130, H-1B and H-2 sections share: one drawing for every field
 * convex/lib/perm/greenCard.ts and workVisa.ts name, labelled from their labels, with the date's limits and the
 * receipt's reading.
 */

import * as React from "react";

import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { CharLimit } from "@/components/ui/char-limit";
import { keepWhole } from "@/components/ui/keep-whole";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { PREMIUM_START_LABELS, type PremiumStartField } from "@convex/lib/premiumForms";
import { LATER_DECISION_LABELS, type LaterDecisionField } from "@convex/lib/laterDecisions";
import { STEP_DETAIL_LABELS } from "@convex/lib/stepDetails";
import { describeTypedReceipt } from "@/lib/uscis/receipt";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { cn } from "@/lib/utils";
import {
  GREEN_CARD_FIELD_LABELS,
  WORK_VISA_FIELD_LABELS,
  workVisaFieldLabel,
  type GreenCardDateField,
  type GreenCardReceiptField,
  type CaseType,
  type WorkVisaDateField,
  type WorkVisaTextField,
} from "@/lib/perm";

type DateField = LaterDecisionField | GreenCardDateField | WorkVisaDateField | PremiumStartField | "i130InterviewDate";
type ReceiptField = GreenCardReceiptField | "h1bReceiptNumber" | "h2ReceiptNumber" | "i907ReceiptNumber";
/** A Department of Labor case number: the LCA's or the H-2 labor certification's. */
type DolNumberField = "lcaCaseNumber" | "h2CaseNumber";

const LABELS: Record<DateField | ReceiptField | DolNumberField, string> = {
  ...GREEN_CARD_FIELD_LABELS,
  ...WORK_VISA_FIELD_LABELS,
  ...LATER_DECISION_LABELS,
  premiumStartDate: PREMIUM_START_LABELS["I-129"],
  i130InterviewDate: STEP_DETAIL_LABELS.i130InterviewDate,
  i907ReceiptNumber: STEP_DETAIL_LABELS.i907ReceiptNumber,
};

/** A native select drawn like the form's other boxes: 16px on a phone (iOS zooms below it) and 44px tall. */
export const SELECT_CLASS = cn(
  "flex min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-2 text-base md:pointer-fine:text-sm",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
  "transition-colors shadow-hard-sm",
);

export interface CaseFieldSource {
  values: Partial<CaseFormData>;
  errors: Record<string, string>;
  dateConstraints: Record<string, DateConstraint>;
  onChange: (field: keyof CaseFormData, value: string | number | boolean | undefined) => void;
  onDateChange: (field: keyof CaseFormData, value: string) => void;
  onBlur: (field: string, value: string | undefined) => void;
}

/** The two box makers, bound to a section's values and handlers. */
export function caseFieldRenderers({ values, errors, dateConstraints, onChange, onDateChange, onBlur }: CaseFieldSource, kind?: CaseType) {
  const labelOf = (field: keyof typeof LABELS) => (field in WORK_VISA_FIELD_LABELS ? workVisaFieldLabel(field as WorkVisaTextField, kind) : LABELS[field]);
  const dateField = (field: DateField, hint?: React.ReactNode) => {
    const constraint = dateConstraints?.[field];
    return (
      <FormField key={field} label={labelOf(field)} name={field} error={errors?.[field]} hint={constraint?.hint || hint}>
        <DateInput
          id={field}
          name={field}
          value={values[field] || ""}
          onChange={(e) => {
            const value = e.target.value;
            onChange(field, value || undefined);
            onDateChange(field, value);
          }}
          onBlur={(e) => onBlur(field, e.target.value || undefined)}
          minDate={constraint?.min}
          maxDate={constraint?.max}
          error={!!errors?.[field]}
        />
      </FormField>
    );
  };

  const receiptField = (field: ReceiptField, empty = "USCIS receipt number (optional)") => {
    const read = describeTypedReceipt(values[field] || "");
    const hint = !read
      ? empty
      : read.tone === "warn"
        ? <span className="text-data-warn-ink">{keepWhole(read.text)}</span>
        : keepWhole(read.text);
    return (
      <FormField key={field} label={labelOf(field)} name={field} error={errors?.[field]} hint={hint}>
        <CharLimit max={50}>
          <Input
            id={field}
            name={field}
            type="text"
            value={values[field] || ""}
            onChange={(e) => onChange(field, e.target.value || undefined)}
            aria-invalid={!!errors?.[field]}
            data-private
            placeholder={`e.g., ${EXAMPLE_ONLINE_RECEIPT}`}
          />
        </CharLimit>
      </FormField>
    );
  };

  /** A DOL case number, typed as the agency prints it on the certification. */
  const dolNumberField = (field: DolNumberField, example: string) => (
    <FormField key={field} label={labelOf(field)} name={field} error={errors?.[field]} hint="As DOL prints it on the certification (optional)">
      <CharLimit max={50}>
        <Input
          id={field}
          name={field}
          type="text"
          value={values[field] || ""}
          onChange={(e) => onChange(field, e.target.value.trim() || undefined)}
          aria-invalid={!!errors?.[field]}
          data-private
          placeholder={`e.g., ${example}`}
        />
      </CharLimit>
    </FormField>
  );

  return { dateField, receiptField, dolNumberField };
}
