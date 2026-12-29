/**
 * The pages that print USCIS's quarterly figures, expired after a server job that changed them
 * (`permtracker-uscis quarterly`, `i140` and `h1b-hub`): the quarterly performance workbooks (each form's median and
 * counts, the I-485 field offices, the employment-based cases awaiting a visa, the I-140s by class and country), the
 * I-129 requests for evidence, the I-140 counts and trends, and the busiest H-1B employers from the hub.
 *
 * Derived by following every reader of those tables (`lib/db/uscisQuarterly`, `lib/db/uscisRfe`, `lib/db/uscisI140`,
 * `lib/db/uscisRecords`, `lib/db/h1bRanks`, `getI140Trends`) to its page through everything the page renders; `route.test.ts` derives the
 * list the same way (test-utils/pageReads.ts), so a page that starts printing one can't keep last quarter's figures
 * for its week-long window. Each employer's own page reads the hub's rows too: those are expired one by one by the
 * hub's loader (`ingest_uscis_h1b_hub.py`, through `/api/revalidate-live-employers`).
 *
 * IN ITS OWN MODULE BECAUSE A `route.ts` MAY NOT EXPORT ANYTHING ELSE (see `revalidate-dol/paths.ts`).
 */
import { BADGE_KINDS } from "@/lib/badge";
import { VISA_TIME_PAGES } from "@/lib/siteMap";

export const USCIS_QUARTERLY_PAGES = [
  // The step's official figures and the sample's count, on the bar beside people's reports (src/lib/db/stepMarks.ts).
  "/visa-bulletin",
  // TPS and DACA print their form's quarter (the I-821 and I-821D medians).
  "/tps",
  "/daca",
  // The parole page counts the quarter's I-131 parole lines.
  "/humanitarian-parole",
  "/opt-tracker",
  // Every program at a glance: each USCIS form's tile prints its quarter's median.
  "/perm-by-the-numbers",
  "/",
  // The record ledger counts the offices in USCIS's I-485 quarter (getRecordLedger, Dec 2 2026).
  "/about",
  "/today",
  "/green-card-timelines",
  "/ceac-visa-status",
  "/nvc-processing-times",
  "/embed/nvc-times",
  "/i140-awaiting-visa",
  // Approved family petitions waiting behind the family cutoffs.
  "/visa-bulletin/family",
  "/i485-by-field-office",
  "/n400-by-field-office",
  // The line under its title states the I-140 median of the newest quarter.
  "/guides/i140-processing-times-and-premium",
  // Waivers and the U, T and VAWA counts, each said in a guide from the same reports.
  "/guides/how-many-waivers-get-approved",
  "/guides/how-many-u-t-and-vawa-petitions-are-approved",
  "/uscis-processing-times",
  "/uscis-rfe-rates",
  // The visa class pages: USCIS's I-129 evidence requests by class.
  ...Object.values(VISA_TIME_PAGES).map((p) => p.href),
  // Premium processing requests by form, from the quarterly I-907 file.
  "/premium-processing",
  "/h1b-employers",
  "/h1b-lottery-odds",
  "/lca-cases",
  "/seasonal-cases",
  "/perm-queue",
  "/self-petition",
  "/tools/i140-trends",
  "/eb-1-green-card",
  "/tools/eb2-vs-eb3",
  "/tools/i485-queue-position",
  "/tools/green-card-timeline",
  "/how-perm-works",
  "/tools/uscis-case-inquiry",
  // The badge catalogue and every badge's canonical address: one read draws them all (lib/badgeData).
  "/badges",
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
  // The embeds other sites carry.
  "/embed/green-card-timeline",
  "/embed/i140-queue",
  "/embed/i140-trends",
  "/embed/i485-by-field-office",
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/reported-timelines",
  // The three that frame the place-in-line page, whose people-ahead count reads the quarterly files.
  "/embed/i485-position",
  "/embed/priority-date",
  "/embed/visa-bulletin",
];

/**
 * Whole families, by FILE path (route groups included), expired with the (route, "page") form: each H-1B state's
 * busiest employers, each field office's I-485 figures, each form's page and its month pages, and each bulletin line
 * (its EB awaiting-visa count). An expired page costs one render on its next visit, and these change four times a year.
 */
export const USCIS_QUARTERLY_PAGE_FAMILIES = [
  "/(site)/(public)/h1b-employers/[state]",
  "/(site)/(public)/i485-by-field-office/[office]",
  "/(site)/(public)/n400-by-field-office/[office]",
  "/(site)/(public)/immigration-by-state/[state]",
  "/(site)/(public)/uscis-service-centers/[center]",
  "/(site)/(public)/uscis-processing-times/[form]",
  "/(site)/(public)/uscis-processing-times/[form]/[month]",
  "/(site)/(public)/visa-bulletin/categories/[line]",
] as const;

/** The article parts that print these figures; every article using one is expired too, read from the articles. */
export const USCIS_QUARTERLY_PARTS = ["EbApprovalsNow", "EbLinesNow", "FieldOfficeRankingNow", "I485LineNow", "JourneyNow"] as const;
