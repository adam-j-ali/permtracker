"use client";

import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { calculateNoticeOfFilingEnd, NOTICE_MIN_BUSINESS_DAYS } from "@/lib/perm";

import { SectionDateField } from "./SectionDateField";

/**
 * The notice of filing: the day it went up, and the day it came down. The end fills itself in, the first day the rule
 * allows; a person's own case takes a later one when the notice stayed up longer, since the wait to file runs from it. A
 * case manager changes theirs on the case page.
 */
export function NoticeOfFilingFields() {
  const { side, formData } = useFormSectionContext();
  const start = formData.noticeOfFilingStartDate;
  return (
    <>
      <SectionDateField field="noticeOfFilingStartDate" label="Notice start" fallbackHint="Notice of filing start date" ownHint="The day the notice went up at work." />
      <SectionDateField
        field="noticeOfFilingEndDate"
        label="Notice end"
        hint={`Fills in, ${NOTICE_MIN_BUSINESS_DAYS} business days after the start`}
        ownHint={`The day the notice came down, at least ${NOTICE_MIN_BUSINESS_DAYS} business days later.`}
        min={start ? calculateNoticeOfFilingEnd(start) : undefined}
        workedOut={side === "firm"}
      />
    </>
  );
}
