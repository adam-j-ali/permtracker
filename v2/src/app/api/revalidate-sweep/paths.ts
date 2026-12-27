import { reviewStages } from "@/components/rfi/stageMeta";
import { BADGE_KINDS } from "@/lib/badge";

/**
 * The pages that render figures our DOL sweep writes: the daily decisions,
 * the live census, the review stages, the sweep's own check time.
 *
 * In its own module because a `route.ts` may export only handler names (see
 * api/revalidate-dol/paths.ts for the build error that rule produces).
 *
 * WHY THE SWEEP EXPIRES THEM. These pages sit on daily or six-hourly windows,
 * and the sweep finishes twice a day. Without this a page can print the
 * previous day's decisions, or "checked against DOL" a day late, for up to a
 * full window after the record moved. Literal paths only, and the generated
 * tails are left to their
 * own windows (see the test's EXCLUDED list for each reason).
 *
 * `__tests__/route.test.ts` re-derives this list from everything each page renders (test-utils/pageReads.ts).
 */
export const SWEEP_PAGES = [
  "/",
  // The About page prints the homepage's record ledger, its "checked" date included.
  "/about",
  // The PERM board's decisions record: every case DOL moved on any day, and the record since 2007.
  "/perm-decision-activity",
  "/perm-case-statuses",
  "/perm-rfi-audit",
  // The same small, closed set as the sitemap. Expiring the hub alone leaves its stage pages cached.
  ...reviewStages().map(({ slug }) => `/perm-rfi-audit/${slug}`),
  "/perm-employers/under-review",
  // The board of totals: the census, holds, decisions per day, RFIs, new filings.
  "/perm-by-the-numbers",
  // Where every step stands: the day's decisions, each status's moves, the census.
  "/today",
  "/tools/green-card-timeline",
  // PERM in pictures: each step's length now, from the planner's own figures.
  "/how-perm-works",
  // Opens with today's holds, from the same document as the page above.
  "/press",
  "/tools/perm-timeline-calculator",
  // The PERM month alert answers with our check's month and its day.
  "/perm-case-alerts",
  "/estimate-scorecard",
  // The PERM board: where DOL is by our daily check (lib/permLine.ts), today's decisions so far, the decisions and
  // the filings by day, and the wait. Each day's own page (/perm-updates/<day>) keeps its half-hour window.
  "/perm-queue",
  // The FAQ's "how long does PERM take" answer.
  "/faq",
  // Its source line prints the date of each status dataset the sweep stamps (DataProvenance), on a week's window.
  "/methodology",
  // The status page prints the sweep's own check time beside each source's state, on a ten-minute window.
  "/status",
  // Opens with the approval rate: DOL's files, then our check's newest 30 days of decisions.
  "/perm-denial-risk",
  // Our own column's freshness is the sweep's record.
  "/compare",
  // Its overview: the cases waiting at DOL by the census, and the last working day's decisions.
  "/for-employers",
  // The wage-request, LCA and H-2A/H-2B summaries, written by
  // pwd-status-direct.yml, which calls this endpoint too.
  "/pwd-cases",
  // Where DOL is in the wage-request line, by the same sweep (src/lib/pwdLine.ts).
  "/tools/pwd-calculator",
  "/lca-cases",
  "/seasonal-cases",
  "/case-search",
  // The pages whose "both sources" block shows our check of DOL's line (StepBothSources, groups "perm", "pwd" or
  // "h1b"), and the pages that print where DOL is by our check (getDolPosition, the PERM line).
  "/green-card-timelines",
  "/ceac-visa-status",
  "/nvc-processing-times",
  "/embed/nvc-times",
  "/h1b-lottery-odds",
  "/perm-cases",
  "/perm-recruitment",
  // The badge catalogue prints each badge's figure, the line's and the review stages' among them.
  "/badges",
  // Guides holding a drawing that reads the sweep (the line, the RFI record): figure-guides-refresh.test.ts
  // holds this list to the guides' own tags.
  "/guides/how-the-perm-queue-works",
  "/guides/perm-appeal-reconsideration-balca",
  "/guides/perm-rfi-issued-what-to-do",
  "/guides/track-a-prevailing-wage-request",
  "/guides/waiting-on-your-green-card",
  // how well the dates have held (EstimateChecksNow), from the nightly checks that follow the full sweep
  "/guides/dol-average-vs-your-wait",
  "/guides/compute-every-perm-deadline",
  "/guides/how-accurate-are-perm-estimates",
] as const;

/**
 * Pages the sweep's figures reach that search engines don't index: the embeds other sites carry, the sign-in and sign-up
 * pages (where DOL is, by our check), the site's summary for AI assistants, and every badge's canonical address (one read
 * draws them all; see revalidate-dol/paths.ts on the variants). Expired with the rest, but kept out of the answer's
 * `paths`, which go to IndexNow and to Cloudflare's purge by page.
 */
export const SWEEP_UNLISTED = [
  "/login",
  "/signup",
  "/llms.txt",
  "/embed/estimate-checks",
  "/embed/green-card-timeline",
  "/embed/perm-processing-times",
  "/embed/perm-queue",
  "/embed/perm-timeline",
  "/embed/pwd-queue",
  "/embed/reported-timelines",
  ...BADGE_KINDS.map((k) => `/badge/${k}.svg`),
];

/**
 * The article parts that print the sweep's figures (where DOL is by our check, the review stages, the holds, the RFI
 * record, every step's length). Every article using one is expired too, read from the articles each run.
 */
export const SWEEP_PARTS = [
  "AppealStepsNow",
  "AppealWaitingNow",
  "DolNow",
  "JourneyNow",
  "QueueFigure",
  "ReconsiderationNow",
  "RfiFigure",
] as const;
