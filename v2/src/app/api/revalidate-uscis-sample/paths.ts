import { BADGE_KINDS } from "@/lib/badge";

/** The pages that print the USCIS sample's figures, expired after each load (`permtracker-uscis uscis-sample`). */
export const USCIS_SAMPLE_PAGES = [
  // What usually comes next after each status (the history load's uscis_sample_next).
  "/uscis-case-statuses",
  // Every program at a glance: the receipts tile prints the newest month the sample saw half decided.
  "/perm-by-the-numbers",
  // The USCIS and visas hub's road shows USCIS's newest day from the sample.
  "/after-perm",
  // The homepage's USCIS band reads where USCIS is with each form (Dec 2 2026).
  "/",
  "/green-card-timelines",
  "/uscis-case-status",
  "/uscis-receipt-blocks",
  // The badge catalogue prints each badge's figure from one read, the sample's among them (lib/badgeData).
  "/badges",
  // The embeds other sites carry.
  "/embed/reported-timelines",
  "/embed/uscis-receipt-blocks",
  // Every badge's canonical address: one read draws them all (see revalidate-dol/paths.ts on the variants).
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
];

export const USCIS_SAMPLE_PAGE_FAMILIES = [
  "/(site)/(public)/uscis-receipt-blocks/[block]",
  "/(site)/(public)/uscis-receipt-blocks/[block]/numbers",
  "/(site)/(public)/uscis-processing-times/[form]",
  "/(site)/(public)/uscis-processing-times/[form]/[month]",
  "/(site)/(public)/i485-by-field-office/[office]",
] as const;
