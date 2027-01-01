"use client";

import { JOB_ORDER_MIN_DAYS } from "@/lib/perm";

import { SectionDateField } from "./SectionDateField";

/** The job order with the state workforce agency: the day it was posted and the day it came down. */
export function JobOrderDays() {
  return (
    <>
      <SectionDateField field="jobOrderStartDate" label="Job order start" fallbackHint="Start date of job order posting" ownHint="The day the job order was posted." />
      <SectionDateField
        field="jobOrderEndDate"
        label="Job order end"
        fallbackHint={`Auto-suggested +${JOB_ORDER_MIN_DAYS} days, editable`}
        ownHint={`The day the job order came down, at least ${JOB_ORDER_MIN_DAYS} days later.`}
      />
    </>
  );
}
