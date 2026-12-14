/**
 * OSHA's inspection types (its data dictionary, DOL dataset 10334), in plain words. A plain module: an employer page's
 * inspections (src/components/entities/SafetyInspections.tsx) and the master search's list of them read it.
 */
export const OSHA_TYPE_WORDS: Readonly<Record<string, string>> = {
  A: "After an accident",
  B: "After a complaint",
  C: "After a referral",
  D: "Monitoring",
  E: "A variance request",
  F: "A follow-up",
  G: "Unplanned, tied to another inspection",
  H: "Planned",
  I: "Planned, tied to another inspection",
  J: "Unplanned, other",
  K: "Planned, other",
  L: "Other",
  M: "After a death or catastrophe",
  N: "Unplanned, an emphasis program",
};
