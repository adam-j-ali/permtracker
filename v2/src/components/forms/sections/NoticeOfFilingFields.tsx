"use client";

import { NOTICE_MIN_BUSINESS_DAYS } from "@/lib/perm";

import { SectionDateField } from "./SectionDateField";

/** The notice of filing: the day it went up, and the day it could come down, worked out in business days. */
export function NoticeOfFilingFields() {
  return (
    <>
      <SectionDateField field="noticeOfFilingStartDate" label="Notice start" fallbackHint="Notice of filing start date" ownHint="The day it went up at work." />
      <SectionDateField
        field="noticeOfFilingEndDate"
        label="Notice end"
        hint={`Auto-calculated +${NOTICE_MIN_BUSINESS_DAYS} business days`}
        ownHint={`Worked out for you: ${NOTICE_MIN_BUSINESS_DAYS} business days from the day it went up.`}
        workedOut
      />
    </>
  );
}
