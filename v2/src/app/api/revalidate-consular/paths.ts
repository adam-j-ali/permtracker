import { VISA_TIME_PAGES } from "@/lib/siteMap";

/**
 * The pages that read State's consular tables, expired when one is stored: the IV Scheduling
 * Status Tool (`lib/db/consularPosts`, `permtracker-uscis iv-tool`, scripts/ingest_iv_scheduling.py),
 * the monthly nonimmigrant issuances by post (`lib/db/nivIssuances`, scripts/ingest_niv_issuances.py)
 * and the yearly refusals by ground (`lib/db/visaRefusals`, scripts/ingest_visa_refusals.py).
 *
 * IN ITS OWN MODULE BECAUSE A `route.ts` MAY NOT EXPORT ANYTHING ELSE (see `revalidate-dol/paths.ts`).
 * `route.test.ts` re-derives the readers from the app tree, so a page added later can't quietly keep
 * last month's table.
 */
export const CONSULAR_PAGES = [
  // Every program at a glance: the consulates tile prints how many are caught up.
  "/perm-by-the-numbers",
  "/consular-posts",
  // The pages whose "both sources" block shows the consulates' headline (StepBothSources, group "consular"): how many
  // consulates are scheduling employment cases on time.
  "/",
  "/green-card-timelines",
  "/nvc-waiting-list",
  // The National Visa Center's weekly dates (scripts/ingest_nvc_timeframes.py), and the pages whose box shows them.
  "/nvc-processing-times",
  "/embed/nvc-times",
  // ...and the badges that print those dates.
  "/badges",
  "/badge/nvc-cases.svg",
  "/badge/nvc-documents.svg",
  "/badge/nvc-questions.svg",
  "/today",
  "/perm-queue",
  "/visa-bulletin",
  "/visa-issuances",
  // Diversity visas issued, and State's refugee admissions report (scripts/ingest_refugee_admissions.py).
  "/diversity-visa",
  "/refugee-admissions",
  // The visa class pages: State's visas issued by class and consulate.
  ...Object.values(VISA_TIME_PAGES).map((p) => p.href),
  // The embeds other sites carry, the same blocks.
  "/embed/consular-posts",
  "/embed/green-card-timeline",
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/reported-timelines",
  // The planner's consulate route names the reader's post and its scheduling month.
  "/tools/green-card-timeline",
  "/how-perm-works",
  // The sitemap child that lists the consulate pages.
  "/sitemaps/pages.xml",
  // State's refusals by ground, every year.
  "/visa-refusals",
  // What each status on State's visa page means, with the yearly 221(g) count.
  "/ceac-visa-status",
  // The 221(g) page: State's yearly 221(g) count, and what people report (scripts/load_visa_holds.py).
  "/221g-administrative-processing",
  // The site search's list of consulate pages (src/app/consulates.json), so a new post is found the day it lands.
  "/consulates.json",
];

/** The article parts that print State's tables (every step's length); each article using one is expired too. */
export const CONSULAR_PARTS = ["JourneyNow"] as const;

/** Whole families, by FILE path (route groups included), expired with the (route, "page") form. */
export const CONSULAR_PAGE_FAMILIES = ["/(site)/(public)/consular-posts/[post]"];
