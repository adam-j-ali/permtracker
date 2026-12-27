"use client";

import { NOTICE_MIN_BUSINESS_DAYS } from "@/lib/perm";

import { SectionDateField } from "./SectionDateField";

/** The notice of filing: the day it went up, and the day it could come down, worked out in business days. */
export function NoticeOfFilingFields() {
  return (
    <>
      <SectionDateField field="noticeOfFilingStartDate" label="Notice start" fallbackHint="Notice of filing start date" />
      <SectionDateField
        field="noticeOfFilingEndDate"
        label="Notice end"
        hint={`Auto-calculated +${NOTICE_MIN_BUSINESS_DAYS} business days`}
        workedOut
      />
    </>
  );
}
