"use client";

/**
 * The date and USCIS receipt boxes the green card and I-130 sections share: one drawing for every field
 * convex/lib/perm/greenCard.ts names, labelled from its labels, with the date's limits and the receipt's reading.
 */

import * as React from "react";

import { FormField } from "@/components/forms/FormField";
import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { CharLimit } from "@/components/ui/char-limit";
import { keepWhole } from "@/components/ui/keep-whole";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { describeTypedReceipt } from "@/lib/uscis/receipt";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { cn } from "@/lib/utils";
import { GREEN_CARD_FIELD_LABELS, type GreenCardDateField, type GreenCardReceiptField } from "@/lib/perm";

/** A native select drawn like the form's other boxes: 16px on a phone (iOS zooms below it) and 44px tall. */
export const SELECT_CLASS = cn(
  "flex min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-2 text-base md:text-sm",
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
export function caseFieldRenderers({ values, errors, dateConstraints, onChange, onDateChange, onBlur }: CaseFieldSource) {
  const dateField = (field: GreenCardDateField, hint?: string) => {
    const constraint = dateConstraints?.[field];
    return (
      <FormField key={field} label={GREEN_CARD_FIELD_LABELS[field]} name={field} error={errors?.[field]} hint={constraint?.hint || hint}>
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

  const receiptField = (field: GreenCardReceiptField) => {
    const read = describeTypedReceipt(values[field] || "");
    const hint = !read
      ? "USCIS receipt number (optional)"
      : read.tone === "warn"
        ? <span className="text-data-warn-ink">{keepWhole(read.text)}</span>
        : keepWhole(read.text);
    return (
      <FormField key={field} label={GREEN_CARD_FIELD_LABELS[field]} name={field} error={errors?.[field]} hint={hint}>
        <CharLimit max={50}>
          <Input
            id={field}
            name={field}
            type="text"
            value={values[field] || ""}
            onChange={(e) => onChange(field, e.target.value || undefined)}
            aria-invalid={!!errors?.[field]}
            placeholder={`e.g., ${EXAMPLE_ONLINE_RECEIPT}`}
          />
        </CharLimit>
      </FormField>
    );
  };

  return { dateField, receiptField };
}
