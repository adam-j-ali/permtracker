/** The pages that print the USCIS sample's figures, expired after each load (`permtracker-uscis uscis-sample`). */
// "/": the homepage's USCIS band reads where USCIS is with each form (Dec 2 2026).
// "/tools": the data hub's row of where USCIS is (Dec 2 2026).
export const USCIS_SAMPLE_PAGES = ["/", "/green-card-timelines", "/tools", "/uscis-case-status", "/uscis-receipt-blocks"] as const;

export const USCIS_SAMPLE_PAGE_FAMILIES = [
  "/(site)/(public)/uscis-receipt-blocks/[block]",
  "/(site)/(public)/uscis-receipt-blocks/[block]/numbers",
  "/(site)/(public)/uscis-processing-times/[form]",
  "/(site)/(public)/uscis-processing-times/[form]/[month]",
  "/(site)/(public)/i485-by-field-office/[office]",
] as const;
