"use client";

import { FormField } from "@/components/forms/FormField";
import { SelectInput } from "@/components/forms/SelectInput";
import { useFormSectionContext, type FormSectionContextValue } from "@/components/forms/useCaseFormSection";
import { CharLimit } from "@/components/ui/char-limit";
import { Input } from "@/components/ui/input";
import { INPUT_LIMITS } from "@convex/lib/validation";

import { US_STATES } from "./recruitment-section.constants";

type Side = FormSectionContextValue["side"];

const TITLE_WORDS: Record<Side, { label: string; hint?: string; example: string }> = {
  firm: { label: "Position title", example: "Enter job position title" },
  own: { label: "Job title", hint: "As your employer writes the title on the PERM.", example: "Software engineer" },
};

/** The job's title: one box in the basic information of the case form and on "The job" page of a person's own case. */
export function JobTitleField({ side = "firm", value, error, onChange, className }: { side?: Side; value: string; error?: string; onChange: (title: string) => void; className?: string }) {
  const words = TITLE_WORDS[side];
  return (
    <FormField label={words.label} name="positionTitle" error={error} hint={words.hint} className={className}>
      <CharLimit max={INPUT_LIMITS.SHORT}>
        <Input
          id="positionTitle"
          name="positionTitle"
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={!!error}
          placeholder={words.example}
        />
      </CharLimit>
    </FormField>
  );
}

const STATE_WORDS: Record<Side, { label: string; hint: string; pick: string }> = {
  firm: { label: "State", hint: "State where job order was posted", pick: "Select state" },
  own: { label: "State you work in", hint: "The job order is posted there too.", pick: "Choose one" },
};

/** The job's state, which is also the job order's. */
export function JobStateField() {
  const { side, formData, errors, onChange } = useFormSectionContext();
  const words = STATE_WORDS[side];
  return (
    <FormField label={words.label} name="jobOrderState" error={errors.jobOrderState} hint={words.hint}>
      <SelectInput
        id="jobOrderState"
        name="jobOrderState"
        value={formData.jobOrderState || ""}
        onChange={(event) => onChange("jobOrderState", event.target.value || undefined)}
        aria-invalid={!!errors.jobOrderState}
        options={US_STATES}
        placeholder={words.pick}
      />
    </FormField>
  );
}
