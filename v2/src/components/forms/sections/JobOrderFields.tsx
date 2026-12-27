"use client";

import { FormField } from "@/components/forms/FormField";
import { SelectInput } from "@/components/forms/SelectInput";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { JOB_ORDER_MIN_DAYS } from "@/lib/perm";

import { US_STATES } from "./recruitment-section.constants";
import { SectionDateField } from "./SectionDateField";

/** The job order with the state workforce agency: its two days, and the state it was posted in. */
export function JobOrderFields() {
  const { side, formData, errors, onChange } = useFormSectionContext();
  return (
    <>
      <SectionDateField
        field="jobOrderStartDate"
        label="Job order start"
        fallbackHint="Start date of job order posting"
        ownHint="The day it was posted."
      />
      <SectionDateField
        field="jobOrderEndDate"
        label="Job order end"
        fallbackHint={`Auto-suggested +${JOB_ORDER_MIN_DAYS} days, editable`}
        ownHint={`The day it came down, at least ${JOB_ORDER_MIN_DAYS} days later.`}
      />
      <FormField
        label="State"
        name="jobOrderState"
        error={errors.jobOrderState}
        hint={side === "firm" ? "State where job order was posted" : "The state it was posted in."}
      >
        <SelectInput
          id="jobOrderState"
          name="jobOrderState"
          value={formData.jobOrderState || ""}
          onChange={(event) => onChange("jobOrderState", event.target.value || undefined)}
          aria-invalid={!!errors.jobOrderState}
          options={US_STATES}
          placeholder="Select state"
        />
      </FormField>
    </>
  );
}
