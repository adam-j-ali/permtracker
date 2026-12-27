"use client";

import { DateInput } from "@/components/forms/DateInput";
import { FormField } from "@/components/forms/FormField";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import type { DateConstraint } from "@/lib/forms/date-constraints";
import { shortDate } from "@convex/lib/months";

/** The case form's fields that hold one day. */
type DayField = {
  [K in keyof CaseFormData]-?: NonNullable<CaseFormData[K]> extends string ? K : never;
}[keyof CaseFormData];

/**
 * What a day's box says on a person's own case: what the day is, and, while the box is empty, the last day the rule
 * leaves for it and why. The rule's own line (`rule.hint`) is written for a case manager.
 */
export function ownDayHint(said: string, rule: DateConstraint | undefined, day: string | undefined): string {
  if (day || !rule?.max || rule.happened) return said;
  return `${said} By ${shortDate(rule.max)} at the latest${rule.why ? `, ${rule.why}` : ""}.`;
}

/**
 * One day on the case form: the rule's first and last day for it (date-constraints.ts), what's wrong with the day
 * typed, and, while it can't be filled in, what it's waiting for.
 */
export function SectionDateField({
  field,
  label,
  hint,
  fallbackHint,
  ownHint,
  warning,
  sundayOnly,
  min,
  workedOut,
}: {
  field: DayField;
  label: string;
  /** Said under the box in place of the rule's own line. */
  hint?: string;
  /** Said under the box when the rule has nothing to say yet. */
  fallbackHint?: string;
  /** What the day is, a whole sentence: said on a person's own case in place of all of the above but what it's waiting for. */
  ownHint: string;
  /** What to look at again in a day that can still be saved. */
  warning?: string;
  sundayOnly?: boolean;
  /** The first day that can be typed, for a day whose rule isn't among date-constraints.ts's. */
  min?: string;
  /** Worked out from another day: shown, never typed. */
  workedOut?: boolean;
}) {
  const { side, formData, errors, autoCalculatedFields, dateConstraints, validationStates, fieldDisabledStates, onChange, onDateChange, onBlur } =
    useFormSectionContext();
  const constraint = dateConstraints[field];
  const waiting = fieldDisabledStates[field];
  const error = errors[field];
  const auto = autoCalculatedFields.has(field);
  const state = workedOut ? undefined : validationStates[field];
  const day = formData[field] as string | undefined;
  const firmHint = hint || (waiting?.disabled ? waiting.reason : constraint?.hint || fallbackHint);
  const said = side === "firm" ? firmHint : waiting?.disabled && !workedOut ? waiting.reason : ownDayHint(ownHint, constraint, day);

  return (
    <FormField label={label} name={field} error={error} warning={warning} hint={said} autoCalculated={auto} validationState={state}>
      <DateInput
        id={field}
        name={field}
        value={day || ""}
        onChange={(event) => {
          const typed = event.target.value;
          onChange(field, (typed || undefined) as CaseFormData[typeof field]);
          onDateChange(field, typed);
        }}
        onBlur={(event) => onBlur(field, event.target.value || undefined)}
        minDate={workedOut ? undefined : (min ?? constraint?.min)}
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
