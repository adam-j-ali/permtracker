import { isBlock } from "@convex/lib/receiptBlocks";
import { BADGE_KINDS } from "@/lib/badge";

/** The most pages one narrow call may expire: an asked block's load names at most 50 blocks, two pages each. */
export const BLOCK_PATHS_MAX = 120;

/**
 * A page an asked block's own load may expire (`{ paths }`, scripts/sample_pages.py's list): the receipt blocks list,
 * or a real block's page or its numbers page.
 */
export function blockPagePath(path: unknown): path is string {
  if (typeof path !== "string" || path.length > 60) return false;
  const [lead, list, block, numbers, ...more] = path.split("/");
  if (lead !== "" || list !== "uscis-receipt-blocks" || more.length > 0) return false;
  if (block === undefined) return true;
  return isBlock(block) && (numbers === undefined || numbers === "numbers");
}

/** The pages that print the USCIS sample's figures, expired after each load (`permtracker-uscis uscis-sample`). */
export const USCIS_SAMPLE_PAGES = [
  // The step's official figures and the sample's count, on the bar beside people's reports (src/lib/db/stepMarks.ts).
  "/embed/green-card-timeline",
  "/embed/i140-trends",
  "/embed/i485-by-field-office",
  "/embed/i485-position",
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/priority-date",
  "/embed/visa-bulletin",
  "/i140-awaiting-visa",
  "/i485-by-field-office",
  "/n400-by-field-office",
  "/perm-queue",
  "/press",
  "/tools/eb2-vs-eb3",
  "/tools/green-card-timeline",
  "/tools/i140-trends",
  "/tools/i485-queue-position",
  "/tools/uscis-case-inquiry",
  // Whether a pasted case's wait is normal, against everyone who filed the same month.
  "/uscis-account-reader",
  "/uscis-processing-times",
  "/uscis-service-centers",
  "/visa-bulletin",
  // What usually comes next after each status (the history load's uscis_sample_next).
  "/uscis-case-statuses",
  // How often the I-140, I-485, I-765 and I-130 showed a request for evidence (the history load's uscis_sample_rfe).
  "/uscis-rfe-rates",
  // Who was approved out of the cases still waiting, by filing month.
  "/uscis-first-in-first-out",
  // How often USCIS meets the premium clock (the history load's uscis_sample_premium).
  "/premium-processing",
  // Every program at a glance: the receipts tile prints the newest month the sample saw half decided.
  "/perm-by-the-numbers",
  // The USCIS and visas hub's road shows USCIS's newest day from the sample.
  "/after-perm",
  // Its newest-days tile prints the newest USCIS day that's whole.
  "/today",
  // The homepage's USCIS band reads where USCIS is with each form (Dec 2 2026).
  "/",
  "/green-card-timelines",
  "/ceac-visa-status",
  "/nvc-processing-times",
  "/embed/nvc-times",
  // Its weekly approvals by filing month, and what became of each filing week.
  "/daca",
  "/uscis-case-status",
  "/uscis-receipt-blocks",
  // The badge catalogue prints each badge's figure from one read, the sample's among them (lib/badgeData).
  "/badges",
  // The guides that show where USCIS has got to with their form (UscisSampleNow).
  "/guides/ead-and-advance-parole-timelines",
  "/guides/i140-processing-times-and-premium",
  "/guides/i485-interview-to-green-card",
  "/guides/i485-timeline-each-step",
  "/guides/i485-transferred-to-field-office",
  "/guides/uscis-processing-times-median-vs-80-percent",
  "/guides/uscis-receipt-number",
  "/guides/uscis-silent-updates",
  "/guides/what-emma-told-you",
  // The guide that shows what came next after each status (StatusNextNow)
  "/guides/what-uscis-case-statuses-mean",
  // llms.txt names the premium clock's figure (getSamplePremium).
  "/llms.txt",
  // The embeds other sites carry.
  "/embed/reported-timelines",
  "/embed/uscis-receipt-blocks",
  // Every badge's canonical address: one read draws them all (see revalidate-dol/paths.ts on the variants).
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
  // The guides that show where the sample says a form stands (UscisSampleNow)
  "/guides/ead-and-advance-parole-timelines",
  "/guides/i140-processing-times-and-premium",
  "/guides/i485-interview-to-green-card",
  "/guides/i485-timeline-each-step",
  "/guides/i485-transferred-to-field-office",
  "/guides/uscis-processing-times-median-vs-80-percent",
  "/guides/uscis-receipt-number",
  "/guides/uscis-silent-updates",
  "/guides/what-emma-told-you",
];

export const USCIS_SAMPLE_PAGE_FAMILIES = [
  "/(site)/(public)/uscis-case-status/[form]",
  "/(site)/(public)/uscis-case-statuses/[status]",
  "/(site)/(public)/uscis-receipt-blocks/[block]",
  "/(site)/(public)/uscis-receipt-blocks/[block]/numbers",
  "/(site)/(public)/uscis-decisions/[form]",
  "/(site)/(public)/uscis-service-centers/[center]",
  "/(site)/(public)/uscis-processing-times/[form]",
  "/(site)/(public)/uscis-processing-times/[form]/[month]",
  "/(site)/(public)/i485-by-field-office/[office]",
  "/(site)/(public)/n400-by-field-office/[office]",
] as const;
