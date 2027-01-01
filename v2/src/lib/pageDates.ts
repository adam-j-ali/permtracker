import type { LiveTimes } from "@/lib/live";
import PAGE_DATES from "@/lib/sitemap/page-dates.json";

/**
 * One date per public page: the day its content last changed.
 *
 * The sitemap's lastmod, the "Updated" line under the breadcrumb and the
 * page's WebPage `dateModified` all come from `pageDate`, so the three can't
 * disagree. Google uses a lastmod only when it's "consistently and verifiably
 * accurate", and shows a date beside a result only when the page shows one
 * and its structured data says the same.
 *
 * The date is the later of two days: the day the page's own words, links or
 * structured data last changed and, for a page that prints figures, the day
 * those figures last moved (its source below). A single page's own day is read
 * from git (page-dates.json, written at deploy by scripts/page_dates.mjs,
 * which passes over styling and refactors); a template's is set by hand in
 * TEMPLATE_DAY.
 *
 * A plain module: the breadcrumb bar is a client component and reads it too.
 */

/** Where a page's figures come from, for the day they last moved. */
export type DateSource =
  /** DOL's own as-of stamp on its processing times. */
  | "dol"
  /** The newest article's published or updated date. */
  | "posts"
  /** The day our status sweep last finished (queue counts, review stages, the daily board). */
  | "sweep"
  /** The newest day the H-1B employer rankings cover. */
  | "h1b"
  /** The newest decision day the law firm rankings' shown years hold. */
  | "firms"
  /** The newest day the cap-exempt employer page's figures cover. */
  | "capExempt"
  /** The last decision day in DOL's published PERM files. */
  | "corpus"
  /** The day the newest shown review was left (Eastern). */
  | "reviews"
  /** The day this site first held the newest visa bulletin (Eastern). */
  | "bulletin"
  /** State's newest IV Scheduling Status Tool update held (its own "Last Updated" day). */
  | "consular"
  /** State's newest visa wait table's own day. */
  | "visaWaits"
  | "borderWaits"
  /** The newest arrival day CBP's airport waits cover. */
  | "airportWaits"
  /** The day State's newest NVC Timeframes page is as of. */
  | "nvc"
  /** The day State's refugee admissions report is as of. */
  | "refugees"
  /** The last day of the newest month in USCIS's monthly report to Congress. */
  | "uscisMonthly"
  /** The Eastern day State's refusals-by-ground table last changed here (a new year, or a corrected one). */
  | "refusals"
  /** The day the USCIS sample's newest load is for (its `as_of`). */
  | "uscisSample"
  /** The Eastern day people's reported timelines were last summed (scripts/lib_reported_summary.py, nightly). */
  | "reported"
  /** The day DOL's Wage and Hour cases run to. */
  | "wageCases"
  /** The day DOL's two debarment lists were last read (daily). */
  | "debarments"
  /** The newest day any of the policy feed's sources was read. */
  | "policy"
  /** The day EOIR's court file is as of. */
  | "courts"
  /** The newest day among every dataset a state's page prints (STATE_PAGE_DATASETS). */
  | "statePage";

export type DateSources = { readonly [K in DateSource]?: string | null } & {
  /** When each self-refreshing source was last read, for the "Live" tag beside the day (src/lib/live.ts). */
  readonly readAt?: LiveTimes;
};

/** For a route missing from page-dates.json: stale rather than false. */
const FALLBACK = "2026-08-24";

/**
 * The day each template last changed what its pages say, set by hand.
 *
 * A `[param]` route serves thousands of pages (the employer template alone
 * about 78,000 sitemap URLs), and git dates it by any word its files change,
 * so one reworded label would tell Google every one of them changed.
 * Google then asks for them all at once, faster than two CPUs build cold pages:
 * from Oct 13 2026 it was turned away 15 to 19% of the time on its busiest days,
 * and Search Console listed employer pages as "Server error (5xx)".
 *
 * Move a template's day when a change alters what each of its pages says (a new
 * answer line, a new section, different figures), never for layout or styling.
 * The figures' own day still moves the date by itself. Started from the git
 * days live on Oct 17 2026, so nothing moved when this table replaced them.
 */
export const TEMPLATE_DAY: Readonly<Record<string, string>> = {
  "/pwd-cases/[month]": "2026-12-22",
  "/blog/[slug]": "2026-10-09",
  "/changelog/[slug]": "2026-10-01",
  "/guides/[slug]": "2026-09-26",
  "/h1b-employers/[state]": "2026-10-17",
  "/i485-by-field-office/[office]": "2026-12-29",
  "/uscis-service-centers/[center]": "2026-12-29",
  "/n400-by-field-office/[office]": "2026-12-29",
  "/law-firm-rankings/[state]": "2026-10-28",
  "/immigration-by-state/[state]": "2026-12-29",
  "/perm-attorneys/[slug]": "2026-10-16",
  "/perm-attorneys/browse/[letter]": "2026-10-15",
  "/perm-cities/[slug]": "2026-10-16",
  "/perm-countries/[slug]": "2026-10-16",
  "/perm-employers/[slug]": "2026-11-30",
  "/perm-employers/browse/[letter]": "2026-10-15",
  "/perm-industries/[slug]": "2026-10-16",
  // Oct 28 2026: every month page gained what moved since yesterday, its status links and its day calendar.
  "/perm-queue/[month]": "2026-10-28",
  "/perm-queue/[month]/[day]": "2026-10-28",
  "/perm-updates/[day]": "2026-11-11",
  // Nov 17 2026: every stage page gained how long its cases have waited, the cases that left and where they went.
  "/perm-rfi-audit/[stage]": "2026-11-17",
  // Oct 29 2026: every occupation page gained the job titles employers filed under its code.
  // Nov 20 2026: and a link to every job title page whose main code is its own.
  // Nov 26 2026: O*NET's newer occupation figures were loaded.
  "/perm-wages/[slug]": "2026-11-26",
  "/perm-wages/browse/[letter]": "2026-10-15",
  // Oct 29 2026: the job title pages are new.
  "/soc-codes/[title]": "2026-11-26",
  // Nov 20 2026: the job title A to Z is new.
  "/soc-codes/browse/[letter]": "2026-11-26",
  // Dec 22 2026: a busy form's month so far is new.
  "/uscis-decisions/[form]": "2026-12-22",
  // Dec 29 2026: each form's case status tracker is new.
  "/uscis-case-status/[form]": "2026-12-29",
  // Dec 24 2026: the status pages are new.
  "/uscis-case-statuses/[status]": "2026-12-24",
  // Oct 28 2026: the form pages are new.
  "/uscis-processing-times/[form]": "2026-10-28",
  // Dec 1 2026: a form's receipt month has its own page to share, with its own link card and dated picture.
  "/uscis-processing-times/[form]/[month]": "2026-12-01",
  "/immigration-courts/[court]": "2026-12-07",
  "/immigration-judges/[judge]": "2026-12-08",
  "/visa-bulletin/[month]": "2026-10-17",
  // Nov 3 2026: the consulate pages are new. Nov 5 2026: each gained the work visas it issued and every nonimmigrant class.
  "/consular-posts/[post]": "2026-11-05",
  // Dec 29 2026: the country wait pages are new.
  "/visa-wait-times/[country]": "2026-12-29",
  "/airport-wait-times/[airport]": "2026-12-29",
  // Dec 29 2026: a page for each land crossing is new.
  "/border-wait-times/[crossing]": "2026-12-29",
  // Dec 29 2026: two sites joined, and a page may link to pages of ours.
  "/compare/[tracker]": "2026-12-29",
  "/compare/uscis-apps": "2026-12-24",
  "/uscis-receipt-blocks/[block]": "2026-11-25",
  "/uscis-receipt-blocks/[block]/numbers": "2026-11-26",
  "/visa-bulletin/categories/[line]": "2026-10-16",
};

/** The day this route's own words last changed: a template's hand-set day, else its git day. */
export function changed(route: string): string {
  if (route.includes("[")) return TEMPLATE_DAY[route] ?? FALLBACK;
  return (PAGE_DATES as Record<string, string>)[route] ?? FALLBACK;
}

/** The later of two dates, where the first may be missing. */
export function newer(a: string | null | undefined, b: string): string {
  return a && a > b ? a : b;
}

/**
 * The figures a page prints, by route. A route left out changes only when
 * its code does.
 */
export const DATE_SOURCE: Readonly<Record<string, DateSource>> = {
  "/": "sweep",
  "/blog": "posts",
  "/guides": "posts",
  "/changelog": "posts",

  "/tools/green-card-timeline": "dol",
  "/tools/perm-timeline-calculator": "dol",
  "/tools/pwd-calculator": "dol",
  "/visa-bulletin": "bulletin",
  "/visa-bulletin/family": "bulletin",
  "/visa-bulletin/categories": "bulletin",
  "/visa-bulletin/categories/[line]": "bulletin",
  "/perm-by-state": "dol",
  "/perm-wages": "corpus",
  "/perm-layoff-disclosures": "corpus",
  "/lca-wages": "dol",
  "/policy-changes": "policy",
  "/debarments": "debarments",
  "/estimate-scorecard": "sweep",
  "/layoffs": "dol",
  "/perm-employers": "corpus",
  "/perm-attorneys": "corpus",
  "/perm-employers/browse": "corpus",
  "/perm-attorneys/browse": "corpus",
  "/perm-wages/browse": "corpus",
  "/perm-employers/browse/[letter]": "corpus",
  "/perm-attorneys/browse/[letter]": "corpus",
  "/perm-wages/browse/[letter]": "corpus",
  "/perm-denial-risk": "dol",

  // Its cards print figures read every day (the receipt sample, the timelines people report), beside the monthly files.
  "/open-data": "sweep",
  "/perm-queue": "sweep",
  "/perm-queue/[month]": "sweep",
  "/perm-queue/[month]/[day]": "sweep",
  "/perm-rfi-audit": "sweep",
  "/perm-rfi-audit/[stage]": "sweep",
  "/perm-decision-activity": "sweep",
  "/perm-updates/[day]": "sweep",
  "/perm-employers/under-review": "sweep",
  // Pages that print the sweep's live record (a case lookup, the case lists, the boards): dated by the day the
  // record was last read, never by their code's last change (a lookup read "Updated November 4" on Nov 6).
  "/perm-case-status": "sweep",
  "/perm-cases": "sweep",
  "/perm-case-statuses": "sweep",
  "/pwd-cases": "sweep",
  "/pwd-cases/[month]": "sweep",
  "/lca-cases": "sweep",
  "/seasonal-cases": "sweep",
  "/case-search": "sweep",
  // It lists every source with the day its data runs to; the case statuses are the newest.
  "/methodology": "sweep",
  "/perm-by-the-numbers": "sweep",
  "/today": "sweep",
  "/perm-employers/compare": "sweep",

  "/h1b-employers": "h1b",
  "/h1b-employers/[state]": "h1b",
  "/law-firm-rankings": "firms",
  "/law-firm-rankings/[state]": "firms",
  "/h1b-cap-exempt-employers": "capExempt",
  "/bright-outlook-jobs": "corpus",

  "/perm-employers/[slug]": "corpus",
  "/perm-attorneys/[slug]": "corpus",
  "/perm-wages/[slug]": "corpus",
  "/perm-cities/[slug]": "corpus",
  "/perm-industries/[slug]": "corpus",
  "/perm-countries/[slug]": "corpus",

  "/reviews": "reviews",

  "/consular-posts": "consular",
  "/nvc-processing-times": "nvc",
  "/refugee-admissions": "refugees",
  "/refugee-asylee-green-cards": "uscisMonthly",
  // Nov 26 2026: a block page said "Updated November 25" over figures loaded on the 26th.
  "/uscis-receipt-blocks": "uscisSample",
  "/uscis-receipt-blocks/[block]": "uscisSample",
  "/uscis-receipt-blocks/[block]/numbers": "uscisSample",
  "/consular-posts/[post]": "consular",
  "/border-wait-times": "borderWaits",
  "/border-wait-times/[crossing]": "borderWaits",
  "/airport-wait-times": "airportWaits",
  "/airport-wait-times/[airport]": "airportWaits",
  "/visa-wait-times": "visaWaits",
  "/visa-wait-times/[country]": "visaWaits",

  "/visa-refusals": "refusals",
  "/wage-violations": "wageCases",
  "/ceac-visa-status": "refusals",
  "/221g-administrative-processing": "refusals",

  "/uscis-decisions/[form]": "uscisSample",
  "/uscis-first-in-first-out": "uscisSample",
  "/uscis-decisions": "uscisSample",
  "/uscis-case-statuses": "uscisSample",
  "/uscis-rfe-rates": "uscisSample",
  "/i140-awaiting-visa": "uscisSample",
  "/premium-processing": "uscisSample",
  "/tools/eb2-vs-eb3": "uscisSample",
  "/tools/i140-trends": "uscisSample",
  "/press": "uscisSample",
  "/uscis-case-status/[form]": "uscisSample",
  "/uscis-case-statuses/[status]": "uscisSample",
  "/uscis-processing-times": "uscisSample",
  "/uscis-processing-times/[form]": "uscisSample",
  "/uscis-processing-times/[form]/[month]": "uscisSample",
  "/green-card-timelines": "reported",
  "/eb-1-green-card": "reported",
  "/h-4-visa": "reported",
  "/niw-processing-time": "reported",
  "/self-petition": "reported",
  "/opt-tracker": "uscisSample",
  "/uscis-silent-updates": "reported",
  "/uscis-account-reader": "reported",
  "/immigration-by-state": "courts",
  "/immigration-by-state/[state]": "statePage",
  "/n400-by-field-office": "uscisSample",
  "/n400-by-field-office/[office]": "uscisSample",
  "/i485-by-field-office": "reported",
  "/i485-by-field-office/[office]": "reported",
  "/uscis-service-centers": "uscisSample",
  "/uscis-service-centers/[center]": "uscisSample",
};

/**
 * Routes whose pages work out their own date and render their own breadcrumb
 * bar with it, the way an article does; the layout's bar steps aside there.
 * An employer with no published record is dated by the newest change among
 * its own cases, a bulletin month by whether it's the newest bulletin, and
 * the H-1B rankings by a doc too large for every page to read, and the
 * reviews page by its newest review, which every other page would wait on if the
 * layout read it, and the sponsor finder's open jobs by the day their lists were
 * read; the layout can't know any of them from the address.
 */
export const OWN_DATE: ReadonlySet<string> = new Set([
  "/perm-employers/[slug]",
  "/visa-bulletin/[month]",
  "/h1b-employers",
  "/h1b-employers/[state]",
  "/law-firm-rankings",
  "/law-firm-rankings/[state]",
  "/h1b-cap-exempt-employers",
  "/reviews",
  "/perm-updates/[day]",
  "/sponsor-finder",
]);

/** Pages whose own heading states the date their text took effect: the breadcrumb prints no second one
 * beside it, and their structured data claims none (scripts/audit_all_pages.py reads this list). */
export const STATES_ITS_DATE: ReadonlySet<string> = new Set(["/privacy", "/terms", "/api-terms", "/accessibility"]);

/**
 * Routes whose pages write their own page node (`<url>#webpage`) with its `dateModified`: the breadcrumb bar still
 * shows the day, and leaves the node to the page, so the page carries one node with that @id, never two. /about's is
 * an AboutPage whose subject is the site's Organization.
 */
export const OWN_PAGE_NODE: ReadonlySet<string> = new Set(["/about"]);

/** A route's date, from its code and its figures. */
export function pageDate(route: string, sources: DateSources): string {
  const source = DATE_SOURCE[route];
  return newer(source ? sources[source] : null, changed(route));
}

/**
 * A bulletin month's date. The newest month is new: it takes the day this site
 * first held it, so the page never says it was updated before it existed. An
 * older month's bulletin never changes, so only its code dates it.
 */
export function bulletinMonthDate(isNewest: boolean, sources: DateSources): string {
  const route = "/visa-bulletin/[month]";
  return isNewest ? newer(sources.bulletin, changed(route)) : changed(route);
}

/**
 * A day's decisions page (/perm-updates/<day>). While DOL works the day, every check can raise its counts, so it takes
 * the day of the last check; a closed day's counts settle the next morning (the 7 AM rule in src/lib/dolDay.ts), so
 * it takes that day, never later than the last check. The template's day wins when it's newer.
 */
export function updatesDayDate(day: string, final: boolean, sources: DateSources): string {
  const route = "/perm-updates/[day]";
  const sweep = sources.sweep ?? null;
  if (!final) return newer(sweep, changed(route));
  const settled = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return newer(sweep && sweep < settled ? sweep : settled, changed(route));
}

/**
 * An employer page's date when its record isn't the published one: the
 * newest change among its own cases (the nightly index's `last_changed`), or
 * the sweep's day for one the builder hasn't dated yet.
 */
/**
 * A published employer's page date, and its sitemap entry's: the template's date or the newest day any of its live
 * cases changed (scripts/build_entity_detail.py, perm_entities.live_changed), the newer. Both read this one rule, so
 * the deploy's page check finds them equal; the page said "Nov 30" over filings it printed to Dec 18 (Dec 21 2026).
 */
export function publishedEmployerDate(liveChanged: string | null | undefined, sources: DateSources): string {
  return newer(liveChanged ?? null, pageDate("/perm-employers/[slug]", sources));
}

export function employerOwnDate(lastChanged: string | null | undefined, sources: DateSources): string {
  return newer(lastChanged || sources.sweep || sources.corpus, changed("/perm-employers/[slug]"));
}

const ROUTES = Object.keys(PAGE_DATES as Record<string, string>);

/**
 * The route a pathname is served by: itself when it's a route, else the
 * template it fills (`/perm-wages/software-developers` is
 * `/perm-wages/[slug]`), preferring the template with the most fixed
 * segments, so `/perm-employers/browse/a` is the letter page. Null for an
 * address no route serves.
 */
export function routeOf(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if ((PAGE_DATES as Record<string, string>)[path]) return path;
  const parts = path.split("/");
  let best: string | null = null;
  let bestFixed = -1;
  for (const route of ROUTES) {
    if (!route.includes("[")) continue;
    const segs = route.split("/");
    if (segs.length !== parts.length) continue;
    let fixed = 0;
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i]!;
      if (seg.startsWith("[") && seg.endsWith("]")) {
        if (!parts[i]) ok = false;
      } else if (seg === parts[i]) {
        fixed++;
      } else {
        ok = false;
      }
      if (!ok) break;
    }
    if (ok && fixed > bestFixed) {
      best = route;
      bestFixed = fixed;
    }
  }
  return best;
}
