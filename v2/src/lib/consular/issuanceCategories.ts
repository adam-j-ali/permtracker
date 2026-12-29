/**
 * The categories State's own symbol legend puts each immigrant visa class in, as scripts/ingest_visa_issuances.py
 * stores them in `visa_issuances.category`. A plain module: the issuance pages read them through
 * src/lib/db/visaIssuances.ts, and the master search lists them as a filter.
 */

export const EMPLOYMENT_CATEGORIES = ["EB-1", "EB-2", "EB-3", "EB-3 other workers", "EB-4", "EB-5"] as const;
/** State's DV classes: DV, DV1, DV2 and DV3. */
export const DIVERSITY_CATEGORY = "Diversity";
export const ALL_CATEGORIES = [
  ...EMPLOYMENT_CATEGORIES,
  "Immediate relatives",
  "Family preferences",
  DIVERSITY_CATEGORY,
  "Special immigrants",
  "Other",
] as const;
