"use client";

import { DateInput } from "@/components/forms/DateInput";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import type { CaseFormData } from "@/lib/forms/case-form-schema";

/** The case form's fields that hold one day. */
type DayField = {
  [K in keyof CaseFormData]-?: NonNullable<CaseFormData[K]> extends string ? K : never;
}[keyof CaseFormData];

/**
 * One day on the case form: the rule's first and last day for it (date-constraints.ts), what's wrong with the day
 * typed, and, while it can't be filled in, what it's waiting for.
 */
export function SectionDateField({
  field,
  label,
  hint,
  fallbackHint,
  sundayOnly,
  workedOut,
}: {
  field: DayField;
  label: string;
  /** Said under the box in place of the rule's own line. */
  hint?: string;
  /** Said under the box when the rule has nothing to say yet. */
  fallbackHint?: string;
  sundayOnly?: boolean;
  /** Worked out from another day: shown, never typed. */
  workedOut?: boolean;
}) {
  const { formData, errors, autoCalculatedFields, dateConstraints, validationStates, fieldDisabledStates, onChange, onDateChange, onBlur } =
    useFormSectionContext();
  const constraint = dateConstraints[field];
  const waiting = fieldDisabledStates[field];
  const error = errors[field];
  const auto = autoCalculatedFields.has(field);
  const state = workedOut ? undefined : validationStates[field];
  const ruleHint = waiting?.disabled ? waiting.reason : constraint?.hint || fallbackHint;

  return (
    <FormField label={label} name={field} error={error} hint={hint || ruleHint} autoCalculated={auto} validationState={state}>
      <DateInput
        id={field}
        name={field}
        value={(formData[field] as string | undefined) || ""}
        onChange={(event) => {
          const day = event.target.value;
          onChange(field, (day || undefined) as CaseFormData[typeof field]);
          onDateChange(field, day);
        }}
        onBlur={(event) => onBlur(field, event.target.value || undefined)}
        minDate={workedOut ? undefined : constraint?.min}
        maxDate={workedOut ? undefined : constraint?.max}
        sundayOnly={sundayOnly}
        autoCalculated={auto}
        error={!!error}
        validationState={state}
        disabled={workedOut || waiting?.disabled}
      />
    </FormField>
  );
}
