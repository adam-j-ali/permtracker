import path from "node:path";
import type { NextConfig } from "next";
import { type SentryBuildOptions, withSentryConfig } from "@sentry/nextjs/config";
import withSerwistInit from "@serwist/next";
import bundleAnalyzer from "@next/bundle-analyzer";
import dolCountries from "./scripts/data/dol_countries.json";
import { convexHttpOrigin } from "./src/lib/convexSite";
import { slugify } from "./src/lib/entitySlug";

/** The languages the site published pages in until Oct 31 2026, and the data pages each had a copy of. */
const RETIRED_LANGUAGES = ["es", "zh", "pt-br", "ko", "vi"] as const;
const RETIRED_LANGUAGE_PAGES = ["/perm-case-status", "/perm-case-alerts", "/email-preferences"] as const;

/**
 * A number the case lookup reads, as one path segment: a DOL case number (G-100-24001-123456, P-100-..., I-200-...,
 * H-300-..., JO-A-300-..., C-500-..., or the older A-12345-12345) or a USCIS receipt (IOE0912345678).
 */
const RECEIPT_NUMBER = "[A-Za-z]{3}[0-9]{10}";
const LOOKUP_NUMBER = `[A-Za-z]{1,2}(?:-[A-Za-z])?-[0-9]{3}-[0-9]{5}-[0-9]{6}|[A-Za-z]-[0-9]{5}-[0-9]{5}|${RECEIPT_NUMBER}`;

/** The forms people share by name alone. */
const SHORT_FORMS = ["n-400", "i-485", "i-130", "i-140", "i-765", "i-131", "i-751", "i-90", "i-129", "i-129f", "i-539", "i-589", "n-600"] as const;

/**
 * Addresses that were never pages here, each asked for by people or their assistants and answered by one page
 * (the server's log, Dec 2026). A near name of an employer, a job, an office or a status is src/lib/nearAddress.ts's.
 */
const ASKED_FOR: readonly [source: string, destination: string][] = [
  // The feed readers' usual addresses.
  ["/feed", "/feed.xml"],
  ["/rss", "/feed.xml"],
  ["/blog/feed", "/feed.xml"],
  ["/blog/rss", "/feed.xml"],
  ["/docs", "/developers"],
  ["/docs/api", "/developers"],
  ["/api-docs", "/developers"],
  ["/docs/mcp", "/developers/mcp"],
  ["/docs/mcp-server", "/developers/mcp"],
  ["/docs/:section/mcp", "/developers/mcp"],
  // Countries DOL's files spelled two ways, each with one page (scripts/data/dol_countries.json).
  ...Object.entries(dolCountries.same).map(([from, to]) => [`/perm-countries/${slugify(from)}`, `/perm-countries/${slugify(to)}`] as [string, string]),
  // The API is at /v1, and the MCP server at /mcp. A 308 keeps the method, headers and body.
  ["/api/v1", "/v1"],
  ["/api/v1/:path*", "/v1/:path*"],
  ["/v1/mcp", "/mcp"],
  ["/mcp/v1", "/mcp"],
  ["/bug-bounty", "/security#report"],
  ["/responsible-disclosure", "/security#report"],
  ["/security/bug-bounty", "/security#report"],
  ["/legal/bug-bounty", "/security#report"],
  ["/legal/security", "/security"],
  ["/legal/terms", "/terms"],
  ["/legal/sub-processors", "/privacy"],
  ["/security/subprocessors", "/privacy"],
  ["/trust", "/security"],
  ["/trust/subprocessors", "/privacy"],
  // What it costs is answered on the home page's questions.
  ["/pricing", "/#faq"],
  ["/company", "/about"],
  ["/perm-states", "/perm-by-state"],
  ["/perm-industry", "/perm-industries"],
  ["/perm-industry/:code", "/perm-industries/:code"],
  ["/perm-occupations", "/perm-wages"],
  ["/perm-occupations/:job", "/perm-wages/:job"],
  ["/perm-jobs", "/perm-wages"],
  ["/perm-jobs/:job", "/perm-wages/:job"],
  ["/perm-employers/city/:city", "/perm-cities/:city"],
  ["/perm-updates/today", "/perm-queue#today"],
  ["/consulates/:post", "/consular-posts/:post"],
  ["/uscis", "/after-perm"],
  ["/uscis/receipt-blocks/:path*", "/uscis-receipt-blocks/:path*"],
  ["/uscis/processing-times/:path*", "/uscis-processing-times/:path*"],
  ["/uscis/receipt-status", "/uscis-case-status"],
  ["/uscis/i485", "/uscis-processing-times/i-485"],
  ["/immigration-courts/judges", "/immigration-judges"],
  // Guides and tools under another name.
  ["/guides/what-is-perm-labor-certification", "/blog/what-is-perm-labor-certification"],
  ["/guides/i485-by-field-office", "/i485-by-field-office"],
  ["/guides/immigrant-visa-pause", "/guides/immigrant-visa-interview-pause"],
  ["/guides/immigrant-visa-interviews-paused", "/guides/immigrant-visa-interview-pause"],
  ["/guides/consulate-interviews-paused", "/guides/immigrant-visa-interview-pause"],
  ["/guides/i140-premium-processing", "/guides/i140-processing-times-and-premium"],
  ["/tools/h1b-lottery-odds", "/h1b-lottery-odds"],
  ["/tools/niw-processing-time", "/niw-processing-time"],
  ["/tools/wage-level-calculator", "/tools/wage-levels"],
  ["/tools/pwd-expiration-calculator", "/tools/pwd-validity"],
  ["/tools/perm-rfi-audit-deadline", "/tools/rfi-deadline"],
  ["/tools/which-green-card-fits", "/tools/which-green-card"],
  ["/tools/n400-early-filing-date", "/tools/n400-early-filing"],
  ["/tools/child-age-out", "/tools/cspa-age-calculator"],
  ["/tools/visas-issued-abroad", "/visa-issuances"],
  ["/tools/track-a-prevailing-wage-request", "/pwd-cases"],
];

/** Occupation pages that answered at a "-2" address until a rebuild gave each its own name back. */
const OCCUPATION_SECOND_SLUGS = [
  "agricultural-sciences-teachers-postsecondary",
  "anthropology-and-archeology-teachers-postsecondary",
  "education-administrators-postsecondary",
  "geography-teachers-postsecondary",
  "healthcare-social-workers",
  "mental-health-and-substance-abuse-social-workers",
  "physics-teachers-postsecondary",
] as const;

// Create bundle analyzer wrapper
const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

// Create Serwist plugin with strict caching rules
// CRITICAL: Only cache static assets (images, fonts)
// NEVER cache HTML/JS/CSS to prevent stale deployment bugs
const withSerwist = withSerwistInit({
  swSrc: "src/app/sw.ts",
  swDest: "public/sw.js",
  // Disable in development to avoid caching issues during dev
  disable: process.env.NODE_ENV === "development",
  // Serwist reloads every open page when the connection comes back (its default); a reader typing into a form lost it.
  // The page and its lists retry on their own instead.
  reloadOnOnline: false,

  // Scope the PRECACHE manifest.
  //
  // The "only cache static assets" note above governs RUNTIME caching in
  // sw.ts, which is a different mechanism. The precache manifest is built
  // separately, and with no exclusions it defaults to everything in public/ —
  // 237 files, 15.18 MB, downloaded up front by every visitor whose browser
  // installs the worker, whether or not they ever open the page an asset
  // belongs to. The rule existed; nothing ever applied it here.
  //
  // Excluded assets are not blocked, only un-prefetched: they fetch when
  // something asks for them, and sw.ts's runtimeCaching still stores them
  // afterwards. The trade changes from "pay for everything up front" to "pay
  // for what you actually view", which is what you want on cellular.
  //
  // It has to be `globPublicPatterns`. The two obvious hooks both fail here,
  // silently, and it is worth writing down why so nobody retries them:
  //
  //   `exclude`            is handed to the webpack InjectManifest plugin,
  //                        which only sees compilation assets (_next/static).
  //                        public/ files never pass through it.
  //   `manifestTransforms` runs BEFORE public/ files exist in the manifest.
  //                        Serwist builds its transform list in this order:
  //                          ...manifestTransforms,
  //                          additionalPrecacheEntriesTransform(publicFiles)
  //                        so a user transform is handed the build output only,
  //                        and the public entries are appended immediately
  //                        after it returns.
  //
  // Neither errors. Both just filter nothing, so a "fix" made there leaves
  // the manifest byte-for-byte unchanged.
  //
  // globPublicPatterns is the glob that produces those entries in the first
  // place, so it is the one place the decision can be made for public/ files.
  // (The `glob` package ignores `!`-negation inside a pattern array, which is
  // why this list names what it keeps rather than what it drops.)
  //
  // PRECACHE ONLY WHAT THE PUSH HANDLER SHOWS. Precaching the public files
  // and build chunks downloads tens of megabytes into every visitor's browser
  // the moment the worker installs, and buys nothing offline: documents are
  // NetworkOnly in sw.ts, so no page opens
  // without the network whatever is precached. The worker's real jobs are push
  // notifications and caching the images a visitor actually views (sw.ts
  // runtimeCaching), and neither needs a precache beyond the two icons a
  // notification displays.
  globPublicPatterns: ["icon-192.png", "badge-72.png"],
  // Every build file (_next/static) out of the precache: `exclude` is the
  // webpack InjectManifest filter, and a condition returning true drops the
  // asset (@serwist/webpack-plugin filterAssets).
  exclude: [() => true],
});

/**
 * The site's Content-Security-Policy, with the one directive that differs
 * between ordinary pages ('none': never framed) and /embed/* ('*': framed by
 * any site that pastes the snippet). Kept as one function so the policies
 * cannot drift apart on anything else.
 *
 * `ahrefs: false` leaves out Ahrefs' analytics host, for a page whose address
 * is itself a key (a recruitment record shared by link, /share/*): the root
 * layout loads Ahrefs' script on every page, and it sends the address it was
 * loaded on. Without its host the browser never fetches the script.
 */
function contentSecurityPolicy(frameAncestors: "'none'" | "'self'" | "*", { ahrefs = true }: { ahrefs?: boolean } = {}): string {
  const analytics = ahrefs ? " https://analytics.ahrefs.com" : "";
  return [
    "default-src 'self'",
    // 'unsafe-eval' only in development, where hot reloading evaluates code.
    // The live site runs nothing that needs it, so an injected string cannot
    // be turned into running code.
    `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://browser.sentry-cdn.com https://challenges.cloudflare.com https://www.googletagmanager.com${analytics}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: blob: https:",
    "font-src 'self' https://fonts.gstatic.com",
    `connect-src 'self' https://*.convex.cloud https://*.convex.site wss://*.convex.cloud https://*.sentry.io https://browser.sentry-cdn.com https://fonts.googleapis.com https://fonts.gstatic.com https://us.i.posthog.com https://us-assets.i.posthog.com https://challenges.cloudflare.com${analytics} https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`,
    "media-src 'self' blob: data:",
    "frame-src 'self' https://*.convex.cloud https://challenges.cloudflare.com",
    "worker-src 'self' blob:",
    `frame-ancestors ${frameAncestors}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * The global array each client chunk pushes itself into, one per deployment.
 *
 * Webpack numbers chunks and modules, and the numbers repeat from build to
 * build. Every build's files stay downloadable (old tabs need them), and Next
 * decodes navigation data, loading the chunks it names, BEFORE it checks which
 * deployment sent it. So a stored response from an older build (a browser's
 * copy, Cloudflare's copy in the hour after a deploy, or a tab left open across
 * one) pushed old chunks into the live runtime under numbers the live build
 * also uses, and a later require found the wrong module or none: "Cannot read
 * properties of undefined (reading 'call')" (Sentry 4Y and 53, Oct 2026). With
 * one array per deployment an old file registers where the live runtime never
 * looks; Next's own check then reloads the page. Unset (dev, tests) keeps
 * webpack's default name.
 */
function chunkLoadingGlobal(deploymentId: string | undefined): string {
  const token = (deploymentId || "").replace(/[^A-Za-z0-9_]/g, "_");
  return token ? `webpackChunk_N_E_${token}` : "webpackChunk_N_E";
}

/**
 * The parts of a search's address that make it list USCIS receipts (src/lib/search/query.ts and plan.ts tablesFor):
 * the receipts picked as a program, any of a receipt's own filters, or a receipt number in a list (three letters and
 * ten digits, a dash or a space allowed after the letters). Each is one `has` condition; any one of them is enough.
 */
const RECEIPT_SEARCH_KEYS: { type: "query"; key: string; value?: string }[] = [
  { type: "query", key: "programs", value: "(?:.*,)?\\s*uscis\\s*(?:,.*)?" },
  ...["form", "center", "block", "received", "received_from", "received_to", "moved", "moved_from", "moved_to"].map(
    (key) => ({ type: "query" as const, key }),
  ),
  { type: "query", key: "numbers", value: ".*[A-Za-z]{3}[\\s-]?\\d{10}.*" },
  // Words holding two receipts are that list too (query.ts parseSearch); one receipt alone opens its own lookup.
  { type: "query", key: "q", value: ".*[A-Za-z]{3}[\\s-]?\\d{10}.*[A-Za-z]{3}[\\s-]?\\d{10}.*" },
];

/** The parts of a search's address that list court cases one by one (src/lib/search/courts.ts readCasesAsk). */
const COURT_CASE_KEYS = ["court_cases", "court_days", "court_days_from", "court_days_to"];

/*
 * The site runs on its own server (Oracle, built on GitHub's ARM runners): a
 * standalone server bundle and a deployment id, so a visitor mid-session
 * during a deploy is never served chunks from a different build.
 */
const nextConfig: NextConfig = {
  // DEV_POLL_MS=1000 makes the dev server look for changes on a timer, for a Mac that has stopped reporting them.
  ...(process.env.DEV_POLL_MS ? { watchOptions: { pollIntervalMs: Number(process.env.DEV_POLL_MS) } } : {}),
  // The deploy's build skips Next's own type check (95 s of an 18-minute deploy, Dec 14 2026): the deploy ships only
  // after the Tests workflow, whose typecheck job runs both typecheckers, passed on the same commit, and pnpm check
  // runs them before every push. Every other build still checks.
  typescript: { ignoreBuildErrors: process.env.BUILD_SKIPS_TYPECHECK === "1" },
  output: "standalone",
  // Next's own page cache with each rendered page packed into one file (page-cache.cjs says why). A dev copy keeps Next's.
  ...(process.env.NODE_ENV === "production" ? { cacheHandler: path.join(process.cwd(), "page-cache.cjs") } : {}),
  deploymentId: process.env.DEPLOYMENT_ID || undefined,
  /*
   * Prerender budget per page, up from the 60s default. A degraded database
   * can serve full-table scans ten times slower while point reads stay fast,
   * and the scan-heavy pages (salary explorer, wages, RFI) then blow the
   * default; a deploy should get slower under a slow database, not fail. This
   * only buys headroom for the aggregate prerenders.
   */
  staticPageGenerationTimeout: 180,
  /*
   * Build output directory, overridable for a side-by-side build.
   *
   * Several sessions can work in this checkout at once, and `.next` is one
   * directory: a `next build` in one of them replaces the artifacts other
   * `next start` servers are reading, and a `next dev` holds the lock.
   * `NEXT_DIST_DIR=.next-<something> pnpm build` gives a session its own
   * output and leaves everyone else's serving.
   *
   * Unset it and nothing changes, so production and CI are untouched. Add
   * any new value to .gitignore before using it.
   */
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  poweredByHeader: false,
  // React Compiler disabled — causes ReferenceError with both Turbopack and Webpack:
  // Turbopack: _ref, _caseData_isProfessionalOccupation (variable scoping)
  // Webpack: int (motion-dom export mangling via Babel)
  // Re-enable when SWC plugin ships: https://github.com/vercel/next.js/issues/78163
  // reactCompiler: true,

  // Serve AVIF (30% smaller than WebP) with WebP fallback
  images: {
    formats: ["image/avif", "image/webp"],
  },

  experimental: {
    // inlineCss stays OFF. On, it inlines ~250KB of styles into EVERY HTML
    // response alongside the linked sheets, the worst of both: uncacheable
    // across pages, re-parsed per navigation, and doubled delivery. Inlining
    // pays only when the CSS is small; this site's is not.
    inlineCss: false,
    // Webpack compiles in a process of its own, which ends before the pages are made. A custom `webpack` function
    // (below) turns that off by default, and the compiler then held several GB while 2,829 pages were made: builds
    // ran out of a 16 GB machine's memory. The function holds no state, so running it in that process is safe.
    webpackBuildWorker: true,
    // Webpack kept every source twice, as text and as bytes. The compiler grew from 4.9 to 6.6 GB in eight days
    // (Dec 30 2026) and a build died at the limit in package.json, which Node reaches at about 80% of the number.
    webpackMemoryOptimizations: true,
    // Tree-shake barrel exports for these packages
    // motion/react removed — its dep motion-dom has ESM export bugs with Webpack
    // zod removed — optimizePackageImports breaks ZodNumber.int() (ReferenceError: int is not defined)
    optimizePackageImports: ["date-fns"],
    // Reuse a visited dynamic page's server payload for 5 minutes on a
    // client navigation. The default is 0, so every click back to the
    // dashboard, cases or calendar re-rendered it on the server behind its
    // loading skeleton: measured on production, 0.5 to 1.3
    // seconds of skeleton per click, with the data already warm. The
    // signed-in pages are client shells whose data comes live from Convex,
    // so a reused shell is never stale; the one public dynamic page is a
    // case lookup, whose answer is dated on the page.
    staleTimes: { dynamic: 300 },
  },

  // Disable Webpack ModuleConcatenationPlugin on client bundles
  // Scope hoisting breaks motion-dom's "int" export (ReferenceError: int is not defined)
  webpack: (config, { isServer }) => {
    if (!isServer && config.optimization) {
      config.optimization.concatenateModules = false;
      // The rules in convex/lib and the barrel over them only declare things, so a page that imports one name from
      // `@/lib/perm` takes that file alone, not every rule the site has.
      config.module?.rules.push({ test: /[\\/](convex[\\/]lib|src[\\/]lib[\\/]perm)[\\/]/, sideEffects: false });
    }
    if (!isServer && config.output) {
      config.output.chunkLoadingGlobal = chunkLoadingGlobal(process.env.DEPLOYMENT_ID);
    }
    return config;
  },

  async rewrites() {
    // EMAILED LINKS ARE SERVED FROM THIS DOMAIN, and answered by Convex.
    //
    // Addressed to `<deployment>.convex.site`, where the handler really
    // lives, a confirm, unsubscribe or preferences link would leak nothing (a
    // deployment name is an endpoint rather than a credential). The problem is
    // trust: an unfamiliar domain, a long opaque token and "click to change
    // your email settings" is the anatomy of a phishing message, on the one
    // email whose whole job is to be clicked.
    //
    // These are GET routes that RENDER a page; the mutation is behind a POST
    // button on it (`stateByToken` says so in its own docstring: "it writes
    // nothing"). That matters here because putting them on the main domain
    // puts them behind mail-gateway prefetching and the site's firewall, and
    // a prefetch of a non-mutating GET is harmless.
    //
    // The Convex origin still answers on every one of these paths, forever:
    // links already in inboxes point there and their tokens never expire.
    // Paths are identical on both hosts so a stale link and a fresh one differ
    // only in origin.
    //
    // DERIVED FROM THE CLOUD URL, not from an env var of its own: a rewrite
    // keyed on a second variable that production lacks would silently not
    // register, and every emailed link would 404 (convexHttpOrigin).
    const convexSite = convexHttpOrigin();
    // Since Oct 2 2026 nginx answers these paths itself (straight to the same
    // backend, never stored, never framed: scripts/oracle/nginx/permtracker.conf,
    // "EMAIL LINKS"), so these rewrites are the fallback for running without it.
    const emailLinkRewrites = convexSite
      ? [
          { source: "/prefs", destination: `${convexSite}/prefs` },
          // `/prefs/:path*` IS NOT REDUNDANT WITH THE LINE ABOVE. The
          // preferences page is server-rendered BY CONVEX and its buttons are
          // a relative `<form method="POST" action="/prefs/update?token=...">`.
          // A relative action resolves against the host the page was served
          // from, so branding the page's URL moves the form's target to
          // permtracker.app too, and with only `/prefs` rewritten the POST
          // would fall through to Next's 404 and never reach Convex: a click
          // on "turn off" would turn nothing off.
          //
          // Across all Convex-rendered HTML a relative `action=`/`href=`
          // appears exactly twice, both pointing at /prefs/update. Every other
          // Convex route is reached by a client fetch that builds an absolute
          // .convex.site URL (/contact, /prefs/request, /timeline/*,
          // /queue-alert/subscribe), so none of those depend on a rewrite.
          //
          // /resend-inbound is deliberately absent: Resend is configured with
          // the .convex.site URL, and that webhook must not depend on our
          // domain or pass our firewall.
          { source: "/prefs/:path*", destination: `${convexSite}/prefs/:path*` },
          { source: "/unsubscribe", destination: `${convexSite}/unsubscribe` },
          { source: "/queue-alert/:path*", destination: `${convexSite}/queue-alert/:path*` },
          { source: "/case-alert/:path*", destination: `${convexSite}/case-alert/:path*` },
          { source: "/cal/:path*", destination: `${convexSite}/cal/:path*` },
          { source: "/uscis-alert/:path*", destination: `${convexSite}/uscis-alert/:path*` },
          { source: "/bulletin-alert/:path*", destination: `${convexSite}/bulletin-alert/:path*` },
          { source: "/employer-alert/:path*", destination: `${convexSite}/employer-alert/:path*` },
          { source: "/block-alert/:path*", destination: `${convexSite}/block-alert/:path*` },
          { source: "/month-alert/:path*", destination: `${convexSite}/month-alert/:path*` },
          { source: "/posted-alert/:path*", destination: `${convexSite}/posted-alert/:path*` },
          { source: "/policy-alert/:path*", destination: `${convexSite}/policy-alert/:path*` },
          { source: "/digest/:path*", destination: `${convexSite}/digest/:path*` },
          { source: "/firm-claim/:path*", destination: `${convexSite}/firm-claim/:path*` },
        ]
      : [];

    // The public forms post to /c/<route> (src/lib/convexSite.ts). nginx relays
    // them in production ("FORMS"); this is the dev server's way there.
    const formRewrites = convexSite ? [{ source: "/c/:path*", destination: `${convexSite}/:path*` }] : [];

    return [
      ...emailLinkRewrites,
      ...formRewrites,
      // PostHog reverse proxy — reduces ad-blocker interference
      {
        source: "/ingest/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      // Lazy-loaded browser bundles (toolbar, surveys, session replay recorder,
      // versioned array config) must also route to the assets host, otherwise
      // they fall through to the catch-all and fail to load on newer posthog-js.
      {
        source: "/ingest/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/ingest/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },

  // Required for PostHog reverse proxy: PostHog client sends requests with
  // trailing slashes (e.g., /ingest/decide/) which Next.js would otherwise
  // 308-redirect, breaking analytics. It turns the redirect off for every
  // route, so the first entry of redirects() puts it back for all the others.
  skipTrailingSlashRedirect: true,

  async redirects() {
    return [
      // One address per page: /perm-queue/ goes to /perm-queue, its query kept. The analytics relay and the routes
      // programs call keep their slash.
      {
        source: "/:path((?!ingest/|c/|api/|v1/|mcp/|_next/|\\.well-known/).+)/",
        destination: "/:path",
        permanent: true,
      },
      // Fix GSC 404s: stray URLs → clean routes
      { source: "/%24", destination: "/", permanent: true },
      // A link printed in a sentence is opened with the sentence's punctuation ("permtracker.app/developers)."),
      // by whatever turned the text into a link. No page's address ends in one of these marks, so the address
      // without them is the page that was meant.
      { source: "/:path(.*[^\\).,;:])([\\).,;:]+)", destination: "/:path", permanent: true },
      // The same with a backtick, and a Markdown link copied with its second half ("…/IOE09376](https:/…").
      { source: "/:path(.*?):ticks((?:%60|`)+)", destination: "/:path", permanent: true },
      { source: "/:path(.*?):bracket((?:\\]|%5D)(?:\\(|%28)):rest(.*)", destination: "/:path", permanent: true },
      // A fragment that arrived encoded ("/uscis-processing-times/i-131%23this-week").
      { source: "/:path(.*?)%23:part([a-z0-9-]+)", destination: "/:path#:part", permanent: true },
      // Old links to /demo land on the data surface: the product is free, so
      // the calculators and signup ARE the trial. Tutorials and resources
      // merged into guides. /corrections points at the corrections log
      // itself, `content/changelog/corrections.mdx`, because a reader typing
      // /corrections wants the corrections. The RECORD is kept whatever shape
      // it takes, because a site arguing its numbers are checkable does not
      // get to drop the list of times they were not.
      { source: "/corrections", destination: "/changelog/corrections", permanent: true },
      // Short addresses people type or paste: a form's own name, with or without its hyphen. The N-400's opens on the
      // page that says when one's own field office gets there.
      ...SHORT_FORMS.flatMap((form) =>
        [form, form.replace("-", "")].map((name) => ({ source: `/${name}`, destination: form === "n-400" ? "/n400-by-field-office" : `/uscis-processing-times/${form}`, permanent: true })),
      ),
      { source: "/perm", destination: "/perm-queue", permanent: true },
      // A shared link cut at its hyphen.
      { source: "/perm-", destination: "/perm-queue", permanent: true },
      { source: "/pwd", destination: "/pwd-cases", permanent: true },
      { source: "/support", destination: "/contact", permanent: true },
      { source: "/consulates", destination: "/consular-posts", permanent: true },
      { source: "/uscis-field-offices", destination: "/i485-by-field-office", permanent: true },
      { source: "/h1b-employers/metro/:metro", destination: "/h1b-employers", permanent: true },
      // An update post renamed for what it now says.
      { source: "/changelog/a-picture-on-every-page", destination: "/changelog/green-card-wait-by-category", permanent: true },
      // The films of Oct 2026, under the names search engines and open tabs still hold (src/lib/constants/films.ts).
      { source: "/videos/explainer-:side(waiting|attorneys).mp4", destination: "/videos/:side-dec-2026.mp4", permanent: true },
      { source: "/videos/explainer-:side(waiting|attorneys)-thumb.webp", destination: "/videos/:side-dec-2026.webp", permanent: true },
      { source: "/tutorials", destination: "/guides", permanent: true },
      { source: "/resources", destination: "/guides", permanent: true },
      { source: "/tutorials/:slug", destination: "/guides/:slug", permanent: true },
      { source: "/resources/:slug", destination: "/guides/:slug", permanent: true },
      // Six analysis pieces live in the blog: they argue a position from our
      // own measured data rather than instructing, which is what the blog is
      // for; guides stays how-to and reference. Their /guides/ URLs are
      // linked from other articles and were in a sitemap Google has read.
      { source: "/guides/explore-perm-wages", destination: "/blog/perm-salary-data-by-occupation", permanent: true },
      { source: "/guides/where-your-filing-month-sits", destination: "/guides/dol-average-vs-your-wait", permanent: true },
      { source: "/guides/why-perm-cases-are-denied", destination: "/blog/why-perm-cases-are-denied", permanent: true },
      { source: "/guides/what-law-firm-volume-tells-you", destination: "/blog/what-law-firm-volume-tells-you", permanent: true },
      { source: "/guides/what-an-employers-perm-record-shows", destination: "/blog/what-an-employers-perm-record-shows", permanent: true },
      { source: "/guides/what-dol-publishes-about-perm", destination: "/blog/what-dol-publishes-about-perm", permanent: true },
      { source: "/guides/how-perm-wage-data-is-published", destination: "/blog/how-perm-wage-data-is-published", permanent: true },
      { source: "/guides/what-to-do-while-you-wait", destination: "/blog/what-to-do-while-you-wait", permanent: true },
      // One page answers what a status means: the guide folded into the status page on Nov 30 2026.
      { source: "/guides/what-perm-case-statuses-mean", destination: "/perm-case-statuses", permanent: true },
      // The status-check guide folded into the case number guide on Nov 30 2026: one page answers where the number is and what it gets you.
      { source: "/guides/check-perm-case-status", destination: "/guides/find-your-dol-case-number", permanent: true },
      { source: "/guides/complete-perm-filing-guide", destination: "/guides/ultimate-perm-guide-2026", permanent: true },
      { source: "/guides/find-a-dol-case-number-by-employer", destination: "/guides/find-your-dol-case-number", permanent: true },
      { source: "/guides/look-up-a-perm-case-by-number", destination: "/guides/find-your-dol-case-number", permanent: true },
      // The salary explorer joined the wages page on Nov 24 2026 (one page per question): its address and its
      // filters in the query string (soc, state, fy, status, city, sector) land on the same filters there.
      { source: "/tools/salary-explorer", destination: "/perm-wages#explore", permanent: true },
      // The PERM board (Dec 2026): three pages folded into sections of /perm-queue, one page for the line, today's
      // decisions, the filings and the wait. A query string carries over (a program or a period asked of the
      // filings). Each day keeps its own page at /perm-updates/<day>, and the decisions record its own drill-down at
      // /perm-decision-activity.
      { source: "/perm-updates", destination: "/perm-queue#today", permanent: true },
      { source: "/filings-by-day", destination: "/perm-queue#filings", permanent: true },
      { source: "/perm-processing-times", destination: "/perm-queue#wait", permanent: true },
      // Your place in the green card line (Dec 13 2026): three pages asked where a priority date stands in the line,
      // and they're one page at the address readers used most. Each old address lands on its own part, and its query
      // (category, country, pd) carries over, so a shared link opens on the same line and date.
      { source: "/tools/priority-date-calculator", destination: "/tools/i485-queue-position#bulletin", permanent: true },
      { source: "/tools/green-card-line", destination: "/tools/i485-queue-position#people-ahead", permanent: true },
      // The same two names without /tools, as people type them.
      { source: "/priority-date-calculator", destination: "/tools/i485-queue-position#bulletin", permanent: true },
      { source: "/green-card-line", destination: "/tools/i485-queue-position#people-ahead", permanent: true },
      // Changing jobs (Dec 23 2026): the retention calculator answered the same question as the job change check, so
      // it's that page's second part.
      { source: "/tools/priority-date-retention", destination: "/tools/job-change-check#exact-days", permanent: true },
      // The I-140 (Dec 23 2026): the queue calculator and the form's own page both answered how long an I-140 takes,
      // so the queue by category and the premium clock are parts of the form's page.
      { source: "/tools/i140-calculator", destination: "/uscis-processing-times/i-140#queue", permanent: true },
      // A short address to give out for DOL's PERM rule (RIN 1205-AC29): our explainer while it's a proposal.
      // Temporary on purpose, so it can point at the final rule's page once DOL publishes one.
      { source: "/perm-rule", destination: "/blog/proposed-perm-rule-rin-1205-ac29", permanent: false },
      // One hub, one name (Dec 2026): the data overview at /tools folded into /today, where every step stands, with
      // its case box, its queue tape, its tour of every data page and its alerts. The exact address only: every
      // calculator keeps its own page under /tools/.
      { source: "/tools", destination: "/today", permanent: true },
      { source: "/demo", destination: "/today", permanent: true },
      { source: "/demo.html", destination: "/today", permanent: true },
      { source: "/register.html", destination: "/signup", permanent: true },
      // The bare path too, or /register is a 404 that Googlebot files under
      // "Not found (404)".
      { source: "/register", destination: "/signup", permanent: true },
      // The addresses people and assistants type for our sign-in and sign-up pages, each a 404 until Nov 26 2026.
      { source: "/sign-in", destination: "/login", permanent: true },
      { source: "/signin", destination: "/login", permanent: true },
      { source: "/log-in", destination: "/login", permanent: true },
      { source: "/sign-up", destination: "/signup", permanent: true },
      // Two statuses the employer census once linked as stage pages that were
      // never built (hasStagePage, Oct 8 2026). Google still holds both and
      // reports them as 404s, so each goes to where the status is defined.
      { source: "/perm-rfi-audit/denied-balca-affirmed", destination: "/perm-case-statuses#denied-balca-affirmed", permanent: true },
      { source: "/perm-rfi-audit/reconsideration-appeals-rfi-issued", destination: "/perm-rfi-audit/reconsideration-appeals", permanent: true },
      { source: "/terms.html", destination: "/terms", permanent: true },
      { source: "/privacy.html", destination: "/privacy", permanent: true },
      { source: "/contact.html", destination: "/contact", permanent: true },
      // Addresses that were never pages here but are asked for every week (the server's log, Dec 2026), each sent to
      // the page that answers what was asked. A query string comes along.
      { source: "/about-us", destination: "/about", permanent: true },
      { source: "/team", destination: "/about", permanent: true },
      { source: "/our-team", destination: "/about", permanent: true },
      { source: "/leadership", destination: "/about", permanent: true },
      { source: "/contact-us", destination: "/contact", permanent: true },
      { source: "/privacy-policy", destination: "/privacy", permanent: true },
      { source: "/legal/privacy", destination: "/privacy", permanent: true },
      { source: "/terms-of-service", destination: "/terms", permanent: true },
      { source: "/employers", destination: "/perm-employers", permanent: true },
      { source: "/perm-backlog", destination: "/perm-queue", permanent: true },
      { source: "/global-visa-wait-times", destination: "/visa-wait-times", permanent: true },
      { source: "/llm.txt", destination: "/llms.txt", permanent: true },
      { source: "/llms-full.txt", destination: "/llms.txt", permanent: true },
      ...ASKED_FOR.map(([source, destination]) => ({ source, destination, permanent: true })),
      // No state list for a territory with no filings: the all-states page, temporary in case one appears.
      { source: "/h1b-employers/american-samoa", destination: "/h1b-employers", permanent: false },
      // Addresses people and checkers ask for that the site answers elsewhere (server logs, Dec 14 2026): a vendor review's
      // subprocessor list is the Privacy Policy's third-party section; "agents" is the developer page (API and MCP).
      { source: "/subprocessors", destination: "/privacy", permanent: false },
      { source: "/legal/subprocessors", destination: "/privacy", permanent: false },
      { source: "/agents", destination: "/developers", permanent: false },
      { source: "/images/favicon-196x196.png", destination: "/icon-192.png", permanent: true },
      // The site's one search box answers at /find?q= (src/app/find/route.ts); /search?q= is the address people type.
      { source: "/search", destination: "/find", permanent: true },
      // A case number or receipt written into the address instead of the lookup's box: the lookup, on that number.
      { source: `/uscis-case-status/:receipt(${RECEIPT_NUMBER})`, destination: "/uscis-case-status?receipt=:receipt", permanent: true },
      { source: `/case/:number(${LOOKUP_NUMBER})`, destination: "/perm-case-status?case=:number", permanent: true },
      { source: `/:list(perm-cases|perm|pwd|pwd-case|lca)/:number(${LOOKUP_NUMBER})`, destination: "/perm-case-status?case=:number", permanent: true },
      { source: `/uscis-receipt/:number(${RECEIPT_NUMBER})`, destination: "/uscis-case-status?receipt=:number", permanent: true },
      // A form's name glued onto a lookup's address in a message ("permtracker.app/uscis-case-statusI-765"): the lookup.
      // Named pages only: Next matches these patterns without regard to case, so a rule over every path would cut the
      // end off a slug that happens to end in letters, a dash and digits.
      { source: "/:page(uscis-case-status|perm-case-status)((?:I|N|G|AR|DS)-[0-9]{2,4}[A-Z]?)", destination: "/:page", permanent: true },
      // Search engines still ask for these occupation pages' "-2" addresses, which answer nothing now.
      ...OCCUPATION_SECOND_SLUGS.map((slug) => ({ source: `/perm-wages/${slug}-2`, destination: `/perm-wages/${slug}`, permanent: true })),
      // Bing reads a queue month's download name ("perm-2026-11.png", MonthShareBlock) as an address beside the page:
      // the month's picture. And the salary explorer's social card went with its page into the wages page.
      { source: "/perm-queue/perm-:month([0-9]{4}-[0-9]{2}).png", destination: "/perm-queue/:month/share.png", permanent: true },
      { source: "/og/salary-explorer.jpg", destination: "/og/perm-wages.jpg", permanent: true },
      // The site is English only since Oct 31 2026. The five language guides and the three translated data
      // pages are in Google's index and in links people saved, so each goes to the English page it was a
      // version of, never to a 404. A query string comes along (Next passes it through), so a translated
      // case lookup lands on the same case.
      ...RETIRED_LANGUAGES.map((lang) => ({ source: `/${lang}`, destination: "/guides/waiting-on-your-green-card", permanent: true })),
      ...RETIRED_LANGUAGE_PAGES.map((page) => ({
        source: `/:lang(${RETIRED_LANGUAGES.join("|")})${page}`,
        destination: page,
        permanent: true,
      })),
    ];
  },

  // Security headers (SOC 2 CC6/CC9)
  async headers() {
    return [
      // The build that made each data answer (src/lib/net/dataFetch.ts): a page from an older build, a tab left open
      // across a release, reloads into the live one before its old script reads an answer whose shape changed.
      ...(process.env.DEPLOYMENT_ID
        ? [{ source: "/api/:path*", headers: [{ key: "x-pt-build", value: process.env.DEPLOYMENT_ID }] }]
        : []),
      {
        // Next.js turns every opengraph-image.tsx into a real, crawlable route.
        // Google crawls them as if they were pages: five of them sat in Search
        // Console under "Crawled - currently not indexed", which is where the one
        // genuinely un-indexed content page was hiding. They are social cards rather than
        // pages, so tell crawlers that directly.
        //
        // This does NOT break the social cards. Facebook, WhatsApp, LinkedIn and X
        // fetch the URL named in the og:image meta tag and ignore robots directives
        // when they do; X-Robots-Tag only governs search indexing.
        //
        // Pattern verified against path-to-regexp 6.3.0 (the version Next resolves):
        // matches /opengraph-image and /<any>/<depth>/opengraph-image-<hash>, and
        // matches no real route on this site.
        source: "/:path*/:og(opengraph-image.*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      {
        source: "/(.*)",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
          {
            // Cross-origin isolation for the top-level window. Lighthouse
            // reports its absence at HIGH severity: without it, any page that
            // opens this one - or that this one opens - keeps a usable
            // `window.opener` reference across origins, which is the handle
            // behind a family of cross-site leak techniques.
            //
            // `same-origin-allow-popups`, NOT `same-origin`. The strict value
            // severs the opener relationship in BOTH directions, which breaks
            // any popup-based OAuth flow - and this app has one, for Google
            // Calendar (src/lib/google/oauth.ts). The `-allow-popups` variant
            // keeps popups WE open able to talk back, while still cutting off
            // references held by pages that opened US, which is where the
            // attack lives. Verified against the report's own recommendation.
            //
            // COEP is deliberately NOT set alongside it: this site embeds
            // third-party widgets (Senja) that do not send CORP headers, and
            // requiring them would blank the embed.
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin-allow-popups",
          },
        ],
      },
      {
        // Framing, split in two. Every page EXCEPT /embed/* refuses to be
        // framed by anyone (clickjacking), exactly as before. The negative
        // lookahead keeps this rule off /embed and /embed/<slug> while still
        // covering a path that merely starts with the letters (/embedded).
        source: "/((?!embed(?:/|$)).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'none'") },
        ],
      },
      {
        // /embed/* exists to be framed by other sites (src/lib/embeds.ts), so
        // it carries no X-Frame-Options and allows any ancestor. Everything
        // else in the policy is identical. noindex because an embed is the
        // tool without its page; its canonical names the full tool.
        source: "/embed/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy("*") },
          { key: "X-Robots-Tag", value: "noindex, follow" },
        ],
      },
      {
        // A recruitment record shared by link (src/app/share): the address is
        // the key. Browsers pass no referrer from it, search engines never
        // index or follow it, and Ahrefs' script, which sends the address it
        // was loaded on, isn't allowed to load. The page is rendered per
        // request, so Next sends it private and no-store. After the rules
        // above, so these keys override theirs.
        source: "/share/:path*",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'none'", { ahrefs: false }) },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // An app asking to sign in (src/app/connect-app): its address carries the app's one-time values, so no
        // referrer, no index and no Ahrefs script, and never framed, which the rule for every page already says.
        source: "/connect-app",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'none'", { ahrefs: false }) },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // A case's own file, shown in a frame on its case page: this site may frame it, nobody else.
        source: "/api/case-documents/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: contentSecurityPolicy("'self'") },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        // Where a Google sign-in that ran in its own window ends (src/lib/auth/googleWindow.ts). With the site's own
        // value the browser would cut that window loose from the sign-in page on its way back from Google, and it
        // might not be able to close itself. The page holds nothing, so there's nothing for an opener to reach.
        source: "/api/google/window",
        headers: [{ key: "Cross-Origin-Opener-Policy", value: "unsafe-none" }],
      },
      // The search's pages that list the USCIS receipts our sample checked are kept out of search engines (Dec 9
      // 2026, the Privacy Policy's "Our sample of USCIS cases"): any address that picks the receipts, names a receipt's
      // own filter, or lists a receipt number. The page itself also says noindex once its script reads the address
      // (MasterSearch), for the board pages that carry the search.
      ...RECEIPT_SEARCH_KEYS.map((has) => ({
        source: "/case-search",
        has: [has],
        headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
      })),
      // So is any address that lists immigration court cases one by one (src/lib/search/courtCases.ts).
      ...["/case-search", "/immigration-courts/explore"].flatMap((source) =>
        COURT_CASE_KEYS.map((key) => ({
          source,
          has: [{ type: "query" as const, key }],
          headers: [{ key: "X-Robots-Tag", value: "noindex, follow" }],
        })),
      ),
    ];
  },
};

const configWithSerwist = withSerwist(nextConfig);

// Sentry configuration options. Typed, so an option a Sentry release removes fails the typecheck: next.config.ts is
// read at build time, where a removed option only logs a warning.
const sentryOptions: SentryBuildOptions = {
  // Suppress source map upload logs during build
  silent: true,

  // Organization and project settings (from env vars)
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,

  // Upload source maps for better stack traces
  // Only upload in production builds with auth token
  ...(process.env.SENTRY_AUTH_TOKEN && {
    widenClientFileUpload: true,
    sourcemaps: {
      disable: false,
    },
  }),

  // We do NOT wire Sentry's client navigation-span instrumentation: tracing is
  // stripped from the bundle (excludeTracing below) and the client SDK is
  // lazy-loaded for errors only, in the authenticated app — public pages ship
  // zero Sentry JS. So `onRouterTransitionStart` (a pure tracing hook) would be
  // inert AND would pull Sentry onto every page. This is Sentry's own official
  // flag for that case (SentryBuildOptions, @sentry/nextjs >=9's #16823); it is
  // a name-only build-time check, so nothing is imported. See the deleted
  // tracesSampleRate in SentryClientInit for the matching runtime side.
  suppressOnRouterTransitionStartWarning: true,

  // Strip unused Sentry modules (~137KB savings)
  bundleSizeOptimizations: {
    excludeTracing: true,
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },

  webpack: {
    automaticVercelMonitors: true,
    treeshake: {
      removeDebugLogging: true,
    },
  },
};

// Only wrap with Sentry in production builds (saves ~2s+ startup in dev)
const hasSentryDsn =
  process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN;
const isProduction = process.env.NODE_ENV === "production";

// Apply bundle analyzer as the outermost wrapper
const finalConfig =
  hasSentryDsn && isProduction
    ? withSentryConfig(configWithSerwist, sentryOptions)
    : configWithSerwist;

export default withBundleAnalyzer(finalConfig);
