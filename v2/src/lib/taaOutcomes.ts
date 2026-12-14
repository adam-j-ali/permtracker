/**
 * DOL's Trade Adjustment Assistance determination codes in DOL's words (its Petition Data Dictionary). A plain module:
 * an employer page's petitions (src/components/entities/TradeAdjustment.tsx) and the master search's list read it.
 */
export const TAA_OUTCOME_WORDS: Readonly<Record<string, string>> = {
  C1: "Certified: imports",
  C2: "Certified: work moved abroad or bought from abroad",
  CU: "Certified: supplier to a certified firm",
  CD: "Certified: downstream of a certified firm",
  C: "Certified",
  P: "Partly certified",
  D: "Denied",
  T: "Investigation ended",
};
