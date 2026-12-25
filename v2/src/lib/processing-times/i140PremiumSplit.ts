/**
 * USCIS's yearly I-140 medians, premium and not, from its historic processing times page: the one place it splits them.
 * Its quarterly file gives a single I-140 median and says nothing about premium processing. The page answers a script
 * with a challenge, so these are read in a browser; scripts/check_ingest_health.py ages `I140_SPLIT_READ_ON`.
 */
export const I140_SPLIT_READ_ON = "2026-12-24";

export const I140_PREMIUM_SPLIT = {
  fiscalYear: 2026,
  premiumMonths: 1,
  otherMonths: 3.6,
  url: "https://egov.uscis.gov/processing-times/historic-pt",
} as const;
