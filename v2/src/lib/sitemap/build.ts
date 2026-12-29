import "server-only";

import { reviewStages } from "@/components/rfi/stageMeta";
import { getAllPosts } from "@/lib/content";
import {
  BROWSE_BUCKETS,
  BROWSE_KINDS,
  browseHref,
  type BrowseBucket,
} from "@/lib/entityBrowse";
import { ENTITY_BASE, entityHref, type EntityKind } from "@/lib/entityPayload";
import { captureError } from "@/lib/sentry";
import { browseCounts } from "@/lib/db/entityBrowse";
import { getBacklogCensus } from "@/lib/db/backlog";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getSweepCoverage } from "@/lib/db/sweepCoverage";
import { getPwdSummary, permScope } from "@/lib/db/pwdCases";
import { GROUP_PATH, listGroups, type GroupKind } from "@/lib/db/groups";
import { countOtherEmployerRanks, getOtherEmployerSlugWindow } from "@/lib/db/otherEmployers";
import { lcaOnlyCities } from "@/lib/db/lcaCities";
import { getH1bSummary } from "@/lib/db/h1bRanks";
import { getFirmRanksSummary } from "@/lib/db/firmRanks";
import { getCapExempt } from "@/lib/db/capExempt";
import { capExemptAsOf } from "@/lib/capExempt";
import { firmRanksAsOf, rankedStates as firmRankedStates } from "@/lib/firmRanks";
import { getSiteReviews } from "@/lib/reviews/read";
import { newestReviewDay } from "@/lib/reviews/senjaParse";
import { rankedStates, stateSlug } from "@/lib/h1bRanks";
import {
  countEntityRanks,
  countLiveOnlyRanks,
  getEmployerLiveChangedWindow,
  getEntitySlugWindow,
  getFreshness,
  getLiveOnlySlugWindow,
  getFamilyBulletinSeries,
  getVisaBulletins,
} from "@/lib/db/publicData";
import { MIRROR_COMPLETE } from "@/lib/liveQueueGate";
import { lineSlugs } from "@/lib/bulletinLines";
import { categoriesIn } from "@/lib/db/bulletin";
import { bulletinDay, getDateSources } from "@/lib/db/dateSources";
import type { BulletinMonth } from "@/lib/perm";
import { SITE_URL } from "@/lib/constants/site";
import { bulletinMonthDate, employerOwnDate, pageDate, publishedEmployerDate, type DateSources } from "@/lib/pageDates";
import { h1bAsOf as summaryAsOf } from "@/lib/h1bRanks";
import { SITEMAP_PAGES } from "@/lib/pageRecord";
import { pickAuditPaths, splitPages, type AuditFamily } from "@/lib/sitemap/audit";
import { MONTH_FORMS } from "@convex/lib/monthAlerts";
import { RIVALS } from "@/lib/compare/rivals";
import { FORM_PAGES } from "@/lib/uscisForms";
import { trackerHref, TRACKER_FORMS } from "@/lib/uscisFormFaces";
import { IMMIGRATION_STATES, immigrationStatePath } from "@/lib/immigrationStates";
import { FIELD_OFFICES, N400_OFFICES_PATH, POSTED_PLACES, USCIS_OFFICES } from "@/lib/uscisOffices";
import { CENTERS, SERVICE_CENTERS_PATH } from "@/lib/serviceCenters";
import { softFail } from "@/lib/softRead";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";
import { CROSSINGS, crossingHref } from "@/lib/borderWaits";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { AIRPORTS, airportHref } from "@/lib/airportWaits";
import { countryWaitHref, hasFigure, waitCountries } from "@/lib/visaWaitCountries";
import { shownCourts } from "@/lib/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";
import { shownJudges } from "@/lib/eoirJudges";
import { getMixBlockTotals, getSampleBlocks, getSampleNext } from "@/lib/db/uscisSample";
import { statusPages } from "@/lib/uscisStatusPages";
import { PAPER_BLOCK_INDEX_MIN, blockForms, parseBlock } from "@/lib/uscisSample";
import { getSocTitlePages } from "@/lib/db/socTitles";
import { SOC_TITLES_BASE, titleBucketCounts } from "@/lib/socTitleBrowse";

/**
 * The sitemap, split into an index and per-kind children.
 *
 * WHY SPLIT WELL UNDER GOOGLE'S 50,000-URL CAP.
 * Google publishes two numbers that are in tension and never reconciles them:
 * a sitemap may be 50 MB / 50,000 URLs, but "Googlebot crawls the first 2MB
 * of a supported file type" and that limit "is applied on the uncompressed
 * data". Nothing in Google's docs says whether the 2 MB fetch limit applies
 * to sitemap XML, and a single file for this site would be past it - on the
 * line of a rule that may or may not exist.
 *
 * The risk is asymmetric: splitting costs a refactor, truncation costs
 * thousands of URLs silently. So: split, and stop caring which limit applies.
 *
 * The second reason is the better one long-term. Search Console can filter
 * the Page indexing report BY SITEMAP, so per-kind children turn one
 * "submitted, N indexed" figure into a coverage number per kind. That is the
 * measurement that would show whether law-firm pages index worse than
 * occupation pages - which matters here, because DOL prints one firm under
 * several spellings and each gets its own leaf page.
 *
 * What we deliberately do NOT do:
 *   - no `changefreq` or `priority`. Google's docs say it "ignores <priority>
 *     and <changefreq> values", and Bing said the same in July 2025. We never
 *     emitted them; measured at 115 bytes per URL, which is a bare loc+lastmod.
 *   - no .gz. It buys zero headroom (both limits are measured uncompressed)
 *     and Cloudflare already serves application/xml compressed.
 *   - no generateSitemaps() in a root sitemap.ts. Next issue #77304 (open)
 *     reports that 404s /sitemap.xml, which is the URL submitted in Search
 *     Console. These are hand-rolled Route Handlers instead.
 */

export interface Entry {
  url: string;
  lastModified: string;
  /** Absolute image URLs for the image sitemap extension. The page's social card, so image search knows the picture exists. */
  images?: string[];
}

/** Children stay well under any limit in play: 5,000 URLs is ~550 KB. */
export const SITEMAP_CHUNK = 5000;


/**
 * A per-kind floor for the catastrophic-loss guard.
 *
 * The old guard summed all three kinds and tripped below 500. Split per kind,
 * a single kind returning nothing has to trip on its own or the other two
 * would mask it.
 */
const MIN_ROWS_PER_KIND = 100;

// A page's day (lib/pageDates.ts), shared with its "Updated" line and its
// WebPage date. Re-exported for the tests and routes that read them here.
export { changed, newer } from "@/lib/pageDates";

export function baseUrl(): string {
  return SITE_URL;
}

/** DOL's own as-of stamp, or null. Optional: it degrades one date. */
async function permAsOf(): Promise<string | null> {
  return getProcessingTimes()
    .then((s) => s?.permAsOf ?? null)
    .catch(softFail("sitemap.permAsOf", null));
}

/**
 * When the DISCLOSURE CORPUS last changed, for the entity URLs.
 *
 * Not `permAsOf()`. That returns DOL's PROCESSING-TIMES as-of, which moves
 * daily - so every entity URL would restamp every day for data that changes
 * four times a year.
 *
 * A lastmod that behaves like a timestamp rather than a fact is one Google
 * discounts, and discounting it costs recrawl priority on exactly the pages
 * whose numbers DID move. Per-row granularity would be better still, but
 * perm_entities carries no change column, and inventing one from the build
 * clock would put us back where we started.
 */
async function corpusAsOf(): Promise<string | null> {
  return getFreshness()
    .then((f) => f["perm-cases"]?.asOf ?? null)
    .catch(softFail("sitemap.corpusAsOf", null));
}

/**
 * Static pages plus MDX content.
 *
 * These keep their OWN dates rather than inheriting the DOL stamp. A uniform
 * quarterly date across pages that change on their own schedule is the one
 * place a shared lastmod would be a false claim, and Google only trusts
 * lastmod that is "consistently and verifiably accurate".
 */
export async function pagesEntries(): Promise<Entry[]> {
  const base = baseUrl();
  // Sorted ascending; an archive read that fails leaves the static list intact
  // rather than failing the whole sitemap. try/catch rather than `.catch`:
  // a test that mocks the module without this export would throw
  // synchronously on the call itself, before any promise existed.
  let bulletinMonths: string[] = [];
  // The category-by-country pages come from the SAME read, so a line page is
  // listed only when the archive holds that line (the route 404s otherwise).
  let bulletinLines: string[] = [];
  try {
    const raw = await getVisaBulletins();
    bulletinMonths = raw.map((r) => r.bulletinMonth).sort();
    bulletinLines = lineSlugs(
      categoriesIn(
        raw.map((b) => ({
          bulletinMonth: b.bulletinMonth,
          finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
          datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
        })),
      ),
    );
  } catch {
    bulletinMonths = [];
    bulletinLines = [];
  }
  // The family lines, from their own charts; a read that fails lists none of them and keeps the employment ones.
  try {
    bulletinLines = [...bulletinLines, ...lineSlugs(categoriesIn(await getFamilyBulletinSeries()))];
  } catch {
    // Left out until the next build of the sitemap.
  }
  // A page per consulate, from the read the consulate index makes; a read that fails lists none
  // and keeps the rest of the file.
  let consularPosts: { slug: string }[] = [];
  try {
    consularPosts = [...(await getConsularIndex()).posts, ...(await getWorkPosts())];
  } catch {
    consularPosts = [];
  }
  // A page per country in State's visa wait table with a figure to show (the others ask not to be indexed).
  let waitPaths: string[] = [];
  try {
    const waits = await getVisaWaits();
    waitPaths = waits ? waitCountries(waits.newest).filter((c) => hasFigure(waits.newest, c.posts)).map((c) => countryWaitHref(c.country)) : [];
  } catch {
    waitPaths = [];
  }
  // A page per immigration court, from the same figures the court pages read; a failed read lists none and keeps the
  // rest of the file.
  let courtSlugs: string[] = [];
  try {
    const eoir = await getEoirCourts();
    courtSlugs = eoir ? shownCourts(eoir).map((c) => c.slug) : [];
  } catch {
    courtSlugs = [];
  }
  // A page per immigration judge, from the same figures the judge pages read; a failed read lists none.
  let judgeSlugs: string[] = [];
  try {
    const judgesDoc = await getEoirJudges();
    judgeSlugs = judgesDoc ? shownJudges(judgesDoc).map((j) => j.slug) : [];
  } catch {
    judgeSlugs = [];
  }
  // A page per USCIS status with enough moves watched, the pages' own rule; a read that fails lists none.
  let statusSlugs: string[] = [];
  try {
    statusSlugs = statusPages(await getSampleNext()).map((s) => s.slug);
  } catch {
    statusSlugs = [];
  }
  // A page per receipt block with sampled cases, from the same figures the block pages read; a read that fails, or a
  // sample not loaded yet, lists none and keeps the rest of the file.
  let sampleBlocks: string[] = [];
  try {
    const doc = await getSampleBlocks();
    sampleBlocks = doc
      ? Object.keys(doc.by_block).filter((b) => parseBlock(b)?.series === "online" && blockForms(doc.by_block[b] ?? {}).length > 0).sort()
      : [];
  } catch {
    sampleBlocks = [];
  }
  // Paper receipts' blocks (Nov 29 2026), from the counts their pages draw, once enough cases are checked that a page
  // goes to search engines (the page's own rule); a failed read lists none of them and keeps the rest.
  try {
    const totals = await getMixBlockTotals();
    const paper = Object.keys(totals).filter((b) => {
      const series = parseBlock(b)?.series;
      return series !== undefined && series !== "online" && (totals[b] ?? 0) >= PAPER_BLOCK_INDEX_MIN;
    });
    sampleBlocks = [...sampleBlocks, ...paper.sort()];
  } catch {
    // keep the online blocks
  }
  // One URL per filing month holding at least one case, read from the SAME
  // census `/perm-queue` builds its month strip from and the month route
  // peeks before rendering (a month whose total is zero 404s there). Listing
  // them from that read is what keeps this file and the router from
  // disagreeing. Unlisted, the month pages are never advertised, and Search
  // Console reports even the month DOL is adjudicating as "URL is unknown to
  // Google". The lastmod
  // is the sweep's own finish date, because the pending counts on every one
  // of these pages move when the sweep runs and at no other time.
  let queueMonths: string[] = [];
  try {
    const census = await getBacklogCensus();
    queueMonths = census.months.filter((m) => m.total > 0).map((m) => m.month);
  } catch {
    queueMonths = [];
  }
  let wageMonths: string[] = [];
  try {
    wageMonths = (permScope(await getPwdSummary())?.byMonth ?? []).filter((m) => m.total > 0).map((m) => m.month);
  } catch {
    wageMonths = [];
  }
  const queueAsOf = (await getSweepCoverage().catch(softFail("sitemap.getSweepCoverage", null)))?.finishedOn ?? null;
  // The top H-1B employer state pages: one per state the default year ranks,
  // from the SAME summary the route's generateStaticParams reads (an unranked
  // state 404s there). Dated by the newest day either source covers.
  let h1bStates: string[] = [];
  let h1bAsOf: string | null = null;
  try {
    const summary = await getH1bSummary();
    if (summary) {
      h1bStates = rankedStates(summary);
      h1bAsOf = summaryAsOf(summary);
    }
  } catch (error) {
    h1bStates = softFail<string[]>("sitemap.h1bStates", [])(error);
  }
  // The law firm ranking state pages: the same summary the route's
  // generateStaticParams reads, dated by the newest decision its years hold.
  let firmStates: string[] = [];
  let firmsAsOf: string | null = null;
  try {
    const summary = await getFirmRanksSummary();
    if (summary) {
      firmStates = firmRankedStates(summary);
      firmsAsOf = firmRanksAsOf(summary);
    }
  } catch {
    firmStates = [];
  }
  // The job titles with a page of their own (soc_title_pages), busiest first, and the A to Z letters
  // that list them, from the same read the letter pages make. A failed read lists none of them and
  // keeps the rest of the sitemap.
  let socTitleSlugs: string[] = [];
  let socTitleLetters: BrowseBucket[] = [];
  try {
    const titlePages = (await getSocTitlePages())?.pages ?? [];
    socTitleSlugs = titlePages.map((p) => p.slug);
    const perLetter = titleBucketCounts(titlePages);
    socTitleLetters = BROWSE_BUCKETS.filter((b) => perLetter[b] > 0);
  } catch {
    socTitleSlugs = [];
    socTitleLetters = [];
  }
  // The cap-exempt employer page, dated by the newest day its figures cover.
  const capExemptDay = capExemptAsOf(await getCapExempt().catch(softFail("sitemap.getCapExempt", null)));
  // The reviews page is dated by its newest review, from the same read the page makes (never throws).
  const reviewsAsOf = newestReviewDay((await getSiteReviews()).reviews);
  const allPosts = getAllPosts();
  if (allPosts.length === 0) {
    captureError(
      new Error(
        "Sitemap built with zero content posts: content/ may be missing or all MDX parses failed",
      ),
    );
  }
  // A FIXED fallback, not `new Date()`, which is what this was.
  //
  // The empty case only happens when the content directory is missing or every
  // MDX parse failed - it is alerted above and the sitemap still ships, which
  // is the right trade. But the date it shipped was the clock's, on `/`,
  // /blog, /guides and /changelog, and that is wrong twice over. It moves
  // every day, which is exactly the "lastmod that behaves like a timestamp
  // rather than a fact" corpusAsOf above exists to avoid and which Google
  // discounts. And `toISOString()` is UTC, so after ~8pm ET it stamps
  // TOMORROW - a future lastmod on the homepage, from a degraded build.
  //
  // A frozen date claims nothing that moves. It is stale rather than false,
  // and staleness is the honest state when the thing it summarises is gone.
  const latest =
    allPosts.length > 0
      ? allPosts.reduce((acc, p) => {
          const d = p.meta.updated ?? p.meta.date;
          return d > acc ? d : acc;
        }, allPosts[0]!.meta.date)
      : "2026-08-24";

  const dol = await permAsOf();
  // Each page's day is `pageDate`: the later of its code's day and the day the
  // figures it prints last moved (DATE_SOURCE in lib/pageDates.ts), the same
  // day its "Updated" line and WebPage date show. /login and /signup stay
  // out - their metadata sets robots:{index:false} and advertising them here
  // would contradict that.
  // The layout's own reads first (the receipt sample, the consulates, the refusals and every source added later), so a
  // page's entry carries the day the page prints; the sitemap's reads below override only the sources it reads itself.
  const sources: DateSources = {
    ...(await getDateSources()),
    dol,
    posts: allPosts.length > 0 ? latest : null,
    sweep: queueAsOf,
    h1b: h1bAsOf,
    firms: firmsAsOf,
    capExempt: capExemptDay,
    corpus: await corpusAsOf(),
    reviews: reviewsAsOf,
    // The day this site first held the newest bulletin, the bulletin pages' own day (the layout reads the same).
    bulletin: await bulletinDay().catch(softFail("sitemap.bulletinDay", null)),
  };
  const at = (route: string) => pageDate(route, sources);
  // The families of pages read above, each listed right after the fixed page it follows. The fixed pages, their order
  // and their cards are the record's (src/lib/pageRecord.ts).
  const after: Record<string, Entry[]> = {
    "/border-wait-times": CROSSINGS.map((c) => ({ url: `${base}${crossingHref(c.slug)}`, lastModified: at("/border-wait-times/[crossing]") })),
    "/airport-wait-times": AIRPORTS.map((a) => ({ url: `${base}${airportHref(a.code)}`, lastModified: at("/airport-wait-times/[airport]") })),
    "/visa-wait-times": waitPaths.map((p) => ({ url: `${base}${p}`, lastModified: at("/visa-wait-times/[country]") })),
    // A page per consulate State's tables name, from the same read the index makes; then each immigration court, each
    // judge and each receipt block, from the reads their pages make.
    "/consular-posts": [
      ...consularPosts.map((p) => ({ url: `${base}/consular-posts/${p.slug}`, lastModified: at("/consular-posts/[post]") })),
      ...courtSlugs.map((c) => ({ url: `${base}/immigration-courts/${c}`, lastModified: at("/immigration-courts/[court]") })),
      ...judgeSlugs.map((j) => ({ url: `${base}/immigration-judges/${j}`, lastModified: at("/immigration-judges/[judge]") })),
      ...sampleBlocks.map((b) => ({ url: `${base}/uscis-receipt-blocks/${b}`, lastModified: at("/uscis-receipt-blocks/[block]") })),
    ],
    // One case status tracker per form whose road the sample draws, a fixed list (`TRACKER_FORMS`).
    "/uscis-case-status": TRACKER_FORMS.map((f) => ({
      url: `${base}${trackerHref(f)}`,
      lastModified: at("/uscis-case-status/[form]"),
    })),
    "/uscis-case-statuses": statusSlugs.map((s) => ({
      url: `${base}/uscis-case-statuses/${s}`,
      lastModified: at("/uscis-case-statuses/[status]"),
    })),
    // One page per tracker compared, a fixed list (`RIVALS`), each dated by the template.
    "/compare": RIVALS.map((t) => ({ url: `${base}/compare/${t.slug}`, lastModified: at("/compare/[tracker]") })),
    // One page per form, a fixed list (`FORM_PAGES`), each dated by the template.
    "/uscis-processing-times": FORM_PAGES.map((f) => ({
      url: `${base}/uscis-processing-times/${f.slug}`,
      lastModified: at("/uscis-processing-times/[form]"),
    })),
    // The month so far for each form a filing month can be followed for, a fixed list, each dated by the template.
    "/uscis-decisions": MONTH_FORMS.map((f) => ({
      url: `${base}/uscis-decisions/${f.toLowerCase()}`,
      lastModified: at("/uscis-decisions/[form]"),
    })),
    // One page per service center, a fixed list (`CENTERS`), each dated by the template.
    "/uscis-service-centers": CENTERS.map((c) => ({
      url: `${base}${SERVICE_CENTERS_PATH}/${c.slug}`,
      lastModified: at("/uscis-service-centers/[center]"),
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
    // One page per USCIS office, a fixed list (`USCIS_OFFICES`), each dated by the template.
    "/i485-by-field-office": [...USCIS_OFFICES, ...POSTED_PLACES].map((o) => ({
      url: `${base}/i485-by-field-office/${o.slug}`,
      lastModified: at("/i485-by-field-office/[office]"),
    })),
    "/immigration-by-state": IMMIGRATION_STATES.map((code) => ({
      url: `${base}${immigrationStatePath(code)}`,
      lastModified: at("/immigration-by-state/[state]"),
    })),
    "/n400-by-field-office": FIELD_OFFICES.map((o) => ({
      url: `${base}${N400_OFFICES_PATH}/${o.slug}`,
      lastModified: at("/n400-by-field-office/[office]"),
    })),
    // The month pages share the hub's gate (below): the route noindexes them on the same constant, and a sitemap must
    // never advertise a page that asks not to be indexed.
    "/perm-queue": queueMonths.map((m) => ({
      url: `${base}/perm-queue/${m}`,
      lastModified: at("/perm-queue/[month]"),
    })),
    // One page per filing month of wage requests, the months the board links (the PERM block's).
    "/pwd-cases": wageMonths.map((m) => ({
      url: `${base}/pwd-cases/${m}`,
      lastModified: at("/pwd-cases/[month]"),
    })),
    // One page per archived bulletin. An older month's table is that month's
    // bulletin and nothing else, so its lastmod is the bulletin's own month;
    // the newest one carries the day this site first held it, because its
    // "since" column moves with the next parse. Never the clock.
    "/visa-bulletin": bulletinMonths.map((m, i) => ({
      url: `${base}/visa-bulletin/${m}`,
      lastModified: bulletinMonthDate(i === bulletinMonths.length - 1, sources),
    })),
    // The hub is a static page and always listed; its line pages only when
    // the archive holds the line (the route 404s otherwise).
    "/visa-bulletin/categories": bulletinLines.map((slug) => ({
      url: `${base}/visa-bulletin/categories/${slug}`,
      lastModified: at("/visa-bulletin/categories/[line]"),
    })),
    "/h1b-employers": h1bStates.map((code) => ({
      url: `${base}/h1b-employers/${stateSlug(code)}`,
      lastModified: at("/h1b-employers/[state]"),
    })),
    // The law firm ranking state pages.
    "/h1b-cap-exempt-employers": firmStates.map((code) => ({
      url: `${base}/law-firm-rankings/${stateSlug(code)}`,
      lastModified: at("/law-firm-rankings/[state]"),
    })),
    // A page for each job title with 50+ filings (scripts/build_soc_titles.py), dated by the template.
    "/bright-outlook-jobs": socTitleSlugs.map((slug) => ({
      url: `${base}/soc-codes/${slug}`,
      lastModified: at("/soc-codes/[title]"),
    })),
    // Their A to Z: each letter a title begins with (an empty letter is noindex).
    "/soc-codes/browse": socTitleLetters.map((b) => ({
      url: `${base}${browseHref(SOC_TITLES_BASE, b)}`,
      lastModified: at("/soc-codes/browse/[letter]"),
    })),
    // One page per review stage. Listed from `reviewStages()`, the same
    // function the route's `generateStaticParams` reads, so the sitemap and
    // the router cannot come to disagree about which of these exist - a
    // sitemap advertising a URL that 404s is a crawl error we published
    // ourselves. The queue group is absent from that list on purpose:
    // ANALYST REVIEW is /perm-queue's subject, not a page here.
    "/perm-employers/under-review": reviewStages().map((s) => ({
      url: `${base}/perm-rfi-audit/${s.slug}`,
      lastModified: at("/perm-rfi-audit/[stage]"),
    })),
  };
  const fixed = SITEMAP_PAGES.flatMap((p) => {
    // Gated on MIRROR_COMPLETE together with the page's own robots directive
    // and its provisional notice: a page carrying provisional counts must not
    // be listed for search, and one that is listed must not still be calling
    // itself provisional. Its month pages go with it.
    if (p.path === "/perm-queue" && !MIRROR_COMPLETE) return [];
    // The homepage is `${base}/`, with the slash: it is the form Google inspects
    // and the form the canonical declares; without it the homepage inspection
    // reads "no referring sitemaps".
    const page: Entry = {
      url: `${base}${p.path}`,
      lastModified: at(p.path),
      ...(p.card ? { images: [`${base}/og/${p.card}.jpg`] } : {}),
    };
    return [page, ...(after[p.path] ?? [])];
  });
  // A family whose page has left the record still goes out, at the end, and says so: a family dropped in silence is
  // thousands of addresses search engines stop hearing about.
  const placed = new Set(SITEMAP_PAGES.map((p) => p.path));
  const orphans = Object.keys(after).filter((path) => !placed.has(path));
  for (const path of orphans) captureError(new Error(`Sitemap: no page ${path} in the record for its family to follow`));
  const statics: Entry[] = [...fixed, ...orphans.flatMap((path) => after[path] ?? [])];

  // Each article's own header picture rides with it, as each static page's
  // card does: every one is its own and credited (article-pictures.test.ts).
  const content: Entry[] = allPosts.map((post) => ({
    url: `${base}/${post.type}/${post.slug}`,
    lastModified: post.meta.updated ?? post.meta.date,
    ...(post.meta.image?.startsWith("/") ? { images: [`${base}${post.meta.image}`] } : {}),
  }));

  return [...statics, ...(await browseEntries(sources)), ...content];
}

/**
 * The A-Z letter pages, at most 81 of them, in the `pages` child.
 *
 * They belong here rather than in a child of their own: 81 URLs is a rounding
 * error against the 5,000-per-child budget, and putting them beside the hubs
 * keeps Search Console's per-sitemap coverage split reading "the three entity
 * corpora" rather than gaining a fourth line nobody asked a question about.
 *
 * A bucket with nothing in it is OMITTED, and the letter page itself carries
 * `robots: noindex` in the same case. Three occupation letters (X, Y, Z) are
 * genuinely empty, and a sitemap that advertises a page saying "nothing here"
 * is asking for exactly the thin-page judgement the rest of this surface works
 * to avoid. The two halves are separate code and must not drift; the sitemap
 * test asserts the count against `browseCounts`.
 *
 * A failed counts read degrades to no letter URLs rather than throwing. Unlike
 * `entityEntries` there is no catastrophic-loss shape to guard against: the
 * detail pages these letters index are already in their own children, so the
 * worst case is that a crawler discovers them one hop later.
 */
async function browseEntries(sources: DateSources): Promise<Entry[]> {
  const root = baseUrl();
  const kinds = Object.values(BROWSE_KINDS);
  // REPORT AND CONTINUE, and this is deliberately the OPPOSITE of what
  // `entityEntries` does. The arithmetic:
  //
  // `pagesEntries` builds ONE child, pages.xml, and 69 of its URLs are the
  // site's most important - `/`, `/faq`, every calculator, every article. The
  // browse letters are 81 more. The entity URLs are NOT here; they are
  // in employer-*.xml and friends, 5,000 apiece, and a browse failure cannot
  // touch them.
  //
  // So throwing would risk the 69 to protect the 81, and the 81 are the
  // cheapest URLs on the site to lose: they are a navigational layer, and
  // every page they lead to is already listed directly in its own child
  // sitemap. Losing them costs a crawl hop. Losing pages.xml costs the
  // homepage.
  //
  // It is not silent either - `captureError` fires. What it is not is visible
  // to GOOGLE, which is a real limitation and the reason to keep the Sentry
  // alert loud rather than to change the failure mode.
  const counts = await Promise.all(
    kinds.map((cfg) =>
      browseCounts(cfg.kind).catch((e: unknown) => {
        captureError(
          e instanceof Error ? e : new Error(`browse counts failed: ${String(e)}`),
        );
        return null;
      }),
    ),
  );
  const out: Entry[] = [];
  kinds.forEach((cfg, i) => {
    const byBucket = counts[i];
    if (!byBucket) return;
    for (const bucket of BROWSE_BUCKETS as readonly BrowseBucket[]) {
      if ((byBucket[bucket] ?? 0) === 0) continue;
      out.push({ url: `${root}${browseHref(cfg.base, bucket)}`, lastModified: pageDate(`${cfg.base}/browse/[letter]`, sources) });
    }
  });
  return out;
}

/**
 * A chunk past a family's last one. The index never lists it, so a request
 * for it (a crawler holding an old index, or someone guessing the next
 * number) is a 404, not a failed read: on Oct 12 2026 a request for
 * employer-16.xml, one past the 15 listed, answered 500 and paged Sentry.
 */
export class ChunkNotListed extends Error {
  /**
   * The first chunk past the end: the hour-cached index can still name it after the count drops (Nov 20 2026,
   * live-employer-5.xml), so the route answers an empty urlset for it, never a 404.
   */
  readonly justPast: boolean;

  constructor(message: string, justPast = false) {
    super(message);
    this.justPast = justPast;
  }
}

/**
 * Whether `chunk` lies past the family's last listed chunk. Asked only after
 * a window came back empty. Chunk 0 is always listed (childNames lists one
 * child per entity kind even at zero), and a count that can't be read
 * answers no, so a real read failure still reports as one.
 */
async function pastLastChunk(chunk: number, count: () => Promise<number>): Promise<{ past: boolean; justPast: boolean }> {
  if (chunk === 0) return { past: false, justPast: false };
  const n = await count().catch(softFail("sitemap.chunkCount", null));
  if (n === null) return { past: false, justPast: false };
  const listed = Math.ceil(n / SITEMAP_CHUNK);
  return { past: chunk >= listed, justPast: chunk === listed };
}

/**
 * One chunk of one entity kind.
 *
 * Slugs come from the entity TABLE, the same source the pages and index
 * tables read. Deriving them here would be a second implementation of the
 * collision rule, and a slug computed two ways is a sitemap entry that 404s.
 */
export async function entityEntries(kind: EntityKind, chunk: number): Promise<Entry[]> {
  const base = baseUrl();
  // ONLY THIS CHUNK'S ROWS. This used to fetch every row of the kind and
  // `.slice()` in JS, which was affordable at two employer chunks and is not
  // at fourteen: each chunk revalidates daily, so it was fourteen reads of
  // 69,204 rows a day to emit the same fourteen files. See
  // getEntitySlugWindow for why the window is a rank RANGE and not an OFFSET.
  const slugs = await getEntitySlugWindow(kind, chunk, SITEMAP_CHUNK);

  // A chunk the index asked for must not come back empty. The old guard
  // compared a whole-kind fetch against MIN_ROWS_PER_KIND; with a window that
  // number is only meaningful for the first chunk, since the last chunk of a
  // kind is legitimately a remainder (occupations hold 1,410 rows in total).
  const floor = chunk === 0 ? MIN_ROWS_PER_KIND : 1;
  if (slugs.length < floor) {
    const end = await pastLastChunk(chunk, () => countEntityRanks(kind));
    if (end.past) {
      throw new ChunkNotListed(`${kind}-${chunk + 1}.xml is past the last listed chunk`, end.justPast);
    }
    const detail =
      `Sitemap child ${kind} chunk ${chunk} built with only ${slugs.length} rows. ` +
      `The database read failed or returned almost nothing.`;
    captureError(new Error(detail));
    // Throw, do not emit. The previous version REPORTED this and shipped the
    // truncated file anyway: while Convex was disabled it captured "0 entity
    // URLs" on every build and the sitemap went out with 46 URLs, telling
    // Google the site has 46 pages. On revalidation Next keeps serving the
    // last good child, so a transient outage costs freshness, not every URL.
    throw new Error(detail);
  }

  // The CORPUS date, not the processing-times one (see corpusAsOf), or the
  // template's own day when that's newer: pageDate, as the page shows it.
  const corpus = (await corpusAsOf()) ?? (await permAsOf());
  const lastModified = pageDate(`${ENTITY_BASE[kind]}/[slug]`, { corpus });
  // A published employer's entry moves with its live cases, by the page's own rule (publishedEmployerDate).
  const live = kind === "employer" ? await getEmployerLiveChangedWindow(chunk, SITEMAP_CHUNK) : null;
  return slugs.map((slug) => ({
    url: `${base}${entityHref(kind, slug)}`,
    lastModified: live ? publishedEmployerDate(live.get(slug), { corpus }) : lastModified,
  }));
}


/**
 * One chunk of the live-only employers: pages the live feed names and the
 * published files do not. Indexable (the page's `generateMetadata` carries
 * the reasoning); listed from `perm_live_only_index`, the nightly table,
 * through a rank window.
 *
 * LASTMOD IS PER PAGE. Each URL carries the day that employer's page last
 * changed (`last_changed`: the newest perm_case_status.fetched_at among its
 * cases, an Eastern date). Not the sweep's finish date on every URL, which
 * would move every night whether a page changed or not: Google uses lastmod
 * only when it is "consistently and verifiably accurate", and a nightly
 * all-rows date reads as a timestamp. The sweep date is only the fallback
 * for a row the builder has not dated yet.
 */
export async function liveEmployerEntries(chunk: number): Promise<Entry[]> {
  const base = baseUrl();
  const slugs = await getLiveOnlySlugWindow(chunk, SITEMAP_CHUNK);
  const floor = chunk === 0 ? MIN_ROWS_PER_KIND : 1;
  if (slugs.length < floor) {
    const end = await pastLastChunk(chunk, countLiveOnlyRanks);
    if (end.past) {
      throw new ChunkNotListed(`live-employer-${chunk + 1}.xml is past the last listed chunk`, end.justPast);
    }
    const detail =
      `Sitemap child live-employer chunk ${chunk} built with only ${slugs.length} rows. ` +
      `The database read failed or the nightly table is empty.`;
    captureError(new Error(detail));
    throw new Error(detail);
  }
  const swept = (await getSweepCoverage().catch(softFail("sitemap.getSweepCoverage", null)))?.finishedOn ?? null;
  const day = { sweep: swept, corpus: await corpusAsOf() };
  return slugs.map(({ slug, lastChanged }) => ({
    url: `${base}/perm-employers/${slug}`,
    lastModified: employerOwnDate(lastChanged, day),
  }));
}

/**
 * Every city, industry and country page (perm_groups, a few thousand rows).
 * Dated by the published corpus, the only thing that moves these figures.
 * A table that isn't there yet lists nothing (both readers answer empty for
 * it). Any other failed read throws, so the last good child stays instead of
 * a day of an empty groups.xml.
 */
export async function groupEntries(): Promise<Entry[]> {
  const base = baseUrl();
  const corpus = await corpusAsOf();
  const kinds: GroupKind[] = ["city", "industry", "country"];
  const [lists, h1bCities] = await Promise.all([
    Promise.all(kinds.map((k) => listGroups(k))),
    // Cities with 20+ H-1B LCAs and no PERM page have a page of their own (Oct 4 2026).
    lcaOnlyCities(),
  ]);
  return [
    ...kinds.flatMap((k, i) =>
      (lists[i] ?? []).map((g) => ({ url: `${base}${GROUP_PATH[k]}/${g.slug}`, lastModified: pageDate(`${GROUP_PATH[k]}/[slug]`, { corpus }) })),
    ),
    ...h1bCities.map((c) => ({ url: `${base}${GROUP_PATH.city}/${c.slug}`, lastModified: pageDate(`${GROUP_PATH.city}/[slug]`, { corpus }) })),
  ];
}

/**
 * One chunk of the employers with no PERM record: those whose filings are
 * H-1B LCAs, wage requests, or H-2A, H-2B and CW-1 (employer_other_index,
 * built nightly). Listed in full by the owner's decision (Oct 3 2026 for the
 * seasonal ones, Oct 4 for the rest); lastmod is each page's own day.
 */
export async function otherEmployerEntries(chunk: number): Promise<Entry[]> {
  const base = baseUrl();
  const slugs = await getOtherEmployerSlugWindow(chunk, SITEMAP_CHUNK);
  const floor = chunk === 0 ? MIN_ROWS_PER_KIND : 1;
  if (slugs.length < floor) {
    const end = await pastLastChunk(chunk, countOtherEmployerRanks);
    if (end.past) {
      throw new ChunkNotListed(`other-employer-${chunk + 1}.xml is past the last listed chunk`, end.justPast);
    }
    const detail =
      `Sitemap child other-employer chunk ${chunk} built with only ${slugs.length} rows. ` +
      `The read failed or the nightly table is empty.`;
    captureError(new Error(detail));
    throw new Error(detail);
  }
  const swept = (await getSweepCoverage().catch(softFail("sitemap.getSweepCoverage", null)))?.finishedOn ?? null;
  const day = { sweep: swept, corpus: await corpusAsOf() };
  return slugs.map(({ slug, lastChanged }) => ({
    url: `${base}/perm-employers/${slug}`,
    lastModified: employerOwnDate(lastChanged, day),
  }));
}

/**
 * The Site Audit list (`./audit` says what's in it and why): the static pages
 * and groups split by template, then the first window of each entity family,
 * the busiest pages first. The same data gives the same list. Each entry keeps
 * its own lastmod. A family that can't be read is left out and reported; the
 * static pages failing fails the list, as it does the sitemap.
 */
export async function auditEntries(): Promise<Entry[]> {
  const optional = (what: string, read: () => Promise<Entry[]>) =>
    read().catch((e: unknown) => {
      captureError(e instanceof Error ? e : new Error(`audit list: ${what} failed: ${String(e)}`));
      return [] as Entry[];
    });
  const [pages, groups, ...entities] = await Promise.all([
    pagesEntries(),
    optional("groups", groupEntries),
    optional("employer", () => entityEntries("employer", 0)),
    optional("attorney", () => entityEntries("attorney", 0)),
    optional("occupation", () => entityEntries("occupation", 0)),
    optional("live-employer", () => liveEmployerEntries(0)),
    optional("other-employer", () => otherEmployerEntries(0)),
  ]);
  const base = baseUrl();
  const byPath = new Map<string, Entry>();
  const pathsOf = (entries: Entry[]) =>
    entries.map((e) => {
      const path = e.url.slice(base.length) || "/";
      byPath.set(path, e);
      return path;
    });
  const { fixed, families } = splitPages(pathsOf([...pages, ...groups]));
  const names = ["employer", "attorney", "occupation", "live-employer", "other-employer"];
  const entityFamilies: AuditFamily[] = entities
    .map((entries, i) => ({ name: names[i] ?? `family-${i}`, paths: pathsOf(entries) }))
    .filter((f) => f.paths.length > 0);
  return pickAuditPaths(fixed, [...families, ...entityFamilies]).flatMap((path) => {
    const entry = byPath.get(path);
    return entry ? [entry] : [];
  });
}

/** The child-sitemap families: three entity kinds, the live-only employers and those with no PERM record. */
export type ChildKind = EntityKind | "live-employer" | "other-employer";

/** Every child sitemap name, in the order the index lists them. */
export async function childNames(): Promise<string[]> {
  const kinds: EntityKind[] = ["employer", "attorney", "occupation"];
  const counts = await Promise.all(kinds.map((k) => countEntityRanks(k)));
  const names = ["pages", "groups"];
  kinds.forEach((kind, i) => {
    const n = Math.max(1, Math.ceil((counts[i] ?? 0) / SITEMAP_CHUNK));
    for (let c = 0; c < n; c += 1) names.push(`${kind}-${c + 1}`);
  });
  // The live-only family degrades to NO children when its table cannot be
  // read: before the first nightly run there is nothing to list, and a family
  // of four that fails must not take the other three families with it.
  const live = await countLiveOnlyRanks().catch((e: unknown) => {
    captureError(e instanceof Error ? e : new Error(`live-only count failed: ${String(e)}`));
    return 0;
  });
  for (let c = 0; c < Math.ceil(live / SITEMAP_CHUNK); c += 1) names.push(`live-employer-${c + 1}`);
  // Same rule for the employers with no PERM record: no table, no children,
  // and the other families stay up.
  const other = await countOtherEmployerRanks().catch((e: unknown) => {
    captureError(e instanceof Error ? e : new Error(`other-employer count failed: ${String(e)}`));
    return 0;
  });
  for (let c = 0; c < Math.ceil(other / SITEMAP_CHUNK); c += 1) names.push(`other-employer-${c + 1}`);
  return names;
}

/** `employer-3` -> { kind: "employer", chunk: 2 }; `live-employer-1` -> { kind: "live-employer", chunk: 0 }. Null for anything else. */
export function parseChildName(
  name: string,
): { kind: ChildKind; chunk: number } | null {
  const m = /^(employer|attorney|occupation|live-employer|other-employer|seasonal-employer)-(\d+)$/.exec(name);
  if (!m) return null;
  const chunk = Number(m[2]) - 1;
  if (!Number.isInteger(chunk) || chunk < 0 || chunk > 999) return null;
  // `seasonal-employer-N` was this family's name from Oct 3 to Oct 4 2026; a
  // crawler that read it then still asks for it, so it answers the same window.
  const kind = m[1] === "seasonal-employer" ? "other-employer" : (m[1] as ChildKind);
  return { kind, chunk };
}

// Both quote marks too: these values also go inside quoted attributes (CodeQL
// js/incomplete-html-attribute-sanitization, Oct 29 2026).
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

export function urlsetXml(entries: Entry[]): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    entries
      .map(
        (e) =>
          `<url><loc>${esc(e.url)}</loc><lastmod>${e.lastModified}</lastmod>${(e.images ?? [])
            .map((i) => `<image:image><image:loc>${esc(i)}</image:loc></image:image>`)
            .join("")}</url>`,
      )
      .join("\n") +
    "\n</urlset>\n"
  );
}

/**
 * The day each child last changed, for the children whose day is known without reading their rows: the page list's
 * newest page, and the families dated by the corpus or their template. An employer chunk's day would be the newest of
 * 5,000 rows, so it carries none: `lastmod` is optional, and one shared day on all 116 lists told Google nothing about
 * which had changed (it left pages.xml unread from Nov 3 to Dec 24 2026 while it read the employer lists weekly).
 */
export async function childDates(pages: readonly Entry[]): Promise<Record<string, string>> {
  const corpus = await corpusAsOf();
  const newest = pages.reduce<string | null>((day, e) => (day === null || e.lastModified > day ? e.lastModified : day), null);
  return {
    ...(newest ? { pages: newest } : {}),
    groups: pageDate(`${GROUP_PATH.city}/[slug]`, { corpus }),
    attorney: pageDate(`${ENTITY_BASE.attorney}/[slug]`, { corpus }),
    occupation: pageDate(`${ENTITY_BASE.occupation}/[slug]`, { corpus }),
  };
}

export function indexXml(names: string[], dates: Readonly<Record<string, string>>): string {
  const base = baseUrl();
  const dated = (name: string) => {
    const day = dates[name.replace(/-\d+$/, "")];
    return day ? `<lastmod>${day}</lastmod>` : "";
  };
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    names
      .map(
        (n) =>
          `<sitemap><loc>${esc(`${base}/sitemaps/${n}.xml`)}</loc>${dated(n)}</sitemap>`,
      )
      .join("\n") +
    "\n</sitemapindex>\n"
  );
}
