/**
 * The pages that render the visa bulletin, expired the day a new one is stored.
 *
 * IN ITS OWN MODULE BECAUSE A `route.ts` MAY NOT EXPORT ANYTHING ELSE (see
 * `revalidate-dol/paths.ts` for the build error that rule prevents).
 *
 * Derived by following every reader of the bulletin tables (`lib/db/bulletin`,
 * `lib/db/bulletinLine`, `getVisaBulletins`, `BulletinBoard`, `badgeData`)
 * to its page. `route.test.ts` re-derives the list from the app tree, so a page
 * added later cannot quietly keep showing last month's cutoffs.
 */
import { BADGE_DEFS } from "@/lib/badge";

export const BULLETIN_PAGES = [
  // The homepage road's bulletin stop names the newest bulletin's month, and its picture is that bulletin's chart.
  "/",
  "/visa-bulletin/employment-chart.webp",
  "/visa-bulletin",
  "/visa-bulletin/family",
  "/visa-bulletin/categories",
  "/tools/green-card-line",
  "/tools/i485-queue-position",
  "/tools/priority-date-calculator",
  // EB-2 and EB-3 side by side for one country, from the newest bulletin.
  "/tools/eb2-vs-eb3",
  // The green card quiz shows each fit's final action date in the newest bulletin.
  "/tools/which-green-card",
  "/self-petition",
  // The USCIS and visas hub's road shows the bulletin's stop.
  "/after-perm",
  // The embeds other sites carry: the bulletin's board, the priority date check, the planner and the queue position.
  "/embed/visa-bulletin",
  "/embed/priority-date",
  "/embed/green-card-timeline",
  "/embed/i485-position",
  // Reads which categories the archive holds; its calculator asks /api/bulletin-line for one line.
  "/tools/cspa-age-calculator",
  "/badges",
  // Draws every bulletin month held.
  "/perm-by-the-numbers",
  // The board: EB-2's cutoff and the newest bulletin's moves.
  "/today",
  "/tools/green-card-timeline",
  "/open-data",
  "/open-data/visa-bulletins.csv",
  "/open-data/visa-bulletins.json",
  // The bulletin gate drawing in this guide steps through the archive.
  "/guides/how-the-visa-bulletin-works",
  "/guides/when-does-the-visa-bulletin-come-out",
  // EB-2 and EB-3 for one country, read live from the newest bulletin (EbLinesNow).
  "/blog/eb2-vs-eb3-by-the-numbers",
  // The sitemap child that lists the month pages, so a new month is advertised
  // the day it lands rather than the next day.
  "/sitemaps/pages.xml",
  // The badges that print a cutoff or the archive's size, derived from the
  // registry for the reason `revalidate-dol` gives: a hand list falls behind.
  ...BADGE_DEFS.filter((d) => d.group === "Visa bulletin" || d.id === "bulletins-held").map(
    (d) => `/badge/${d.id}.svg`,
  ),
];

/**
 * Whole families, expired with the (route, "page") form. Every month page names
 * the newest bulletin and links to the next month, and every category line page
 * shows the current cutoff, so all of them go stale together.
 *
 * Expiring a whole family is cheap: an expired page costs one render on its
 * next visit and nothing if nobody opens it, so every month page and every
 * line page is rendered on demand.
 *
 * THE PATTERN IS THE FILE PATH, ROUTE GROUPS INCLUDED. Next tags a page from its
 * file path (`/(site)/(public)/visa-bulletin/[month]/page`), and
 * `revalidatePath(p, "page")` expires the tag `p + "/page"`. Without the groups
 * the call matches nothing and says nothing; the test checks each pattern
 * against a real `page.tsx`.
 */
/**
 * The article parts that print the bulletin (its rows, the newest release, the cutoff drawing, EB-2 against EB-3, every
 * step's length). Every article using one is expired too, read from the articles each run (`postsUsing`).
 */
export const BULLETIN_PARTS = ["BulletinFigure", "BulletinReleaseNow", "BulletinRowsNow", "EbLinesNow", "JourneyNow"] as const;

export const BULLETIN_PAGE_FAMILIES = [
  "/(site)/(public)/visa-bulletin/[month]",
  "/(site)/(public)/visa-bulletin/categories/[line]",
] as const;
