import type { MetadataRoute } from 'next'
import { SITE_URL } from "@/lib/constants/site";

/** Public pages whose path starts with a disallowed prefix. */
export const PUBLIC_UNDER_A_DISALLOW = ['/api-terms']

/**
 * The documents that describe the API and the MCP server, open under '/v1' and '/mcp': a directory or an assistant
 * reads them to list us. Each answers noindex, so none shows as a search result; the answers themselves stay closed.
 */
export const DOCUMENTS_UNDER_A_DISALLOW = ['/v1/openapi.json', '/v1/postman.json', '/mcp/server-card']

export default function robots(): MetadataRoute.Robots {
  const baseUrl = SITE_URL

  // A robots.txt path is a PREFIX match, so '/admin' covers '/admin', '/admin/'
  // and '/admin/security' alike. No trailing slashes: '/admin/' does NOT match
  // the bare path, so it never blocks '/admin', and Googlebot would crawl
  // '/admin' and '/dashboard' and file them in Search Console as indexing
  // errors. Nothing would leak (they 307 to /login, which is noindex), but it
  // spends crawl budget on routes that can never be served to a crawler.
  //
  // The prefix semantics cut both ways: a future public page at '/settings-guide'
  // or '/timeline-explained' would be silently blocked by the entries below.
  // Check this list before adding a public route that starts with one of them.
  const authDisallow = [
    '/api',           // API routes - internal only
    // The public API and the MCP server answer programs, not readers; /developers
    // documents them and is the page to index.
    '/v1',
    '/mcp',
    // The public forms' relay to the backend (src/lib/convexSite.ts): posts, never pages.
    '/c/',
    '/dashboard',     // Authenticated dashboard
    '/admin',         // Authenticated admin dashboard
    '/cases',         // Authenticated case management (all /cases/* routes)
    '/calendar',      // Authenticated calendar view
    '/timeline',      // Authenticated timeline view
    '/notifications', // Authenticated notifications
    '/settings',      // Authenticated user settings
    // The lookup page is indexable; its query-string variants are not worth a
    // crawl. Every case number on the site links to one, each is a dynamic
    // render that can ask DOL live, and a crawler walking thousands of them is
    // pure cost, in database reads and DOL requests.
    '/perm-case-status?',
    // A USCIS receipt in the address is one person's number. Its page is noindex already; a crawler following a shared
    // link must not set off a status lookup with a number nobody typed (USCIS's API terms ask for the person's consent).
    '/uscis-case-status?',
    // Each receipt block's list of checked numbers (Nov 29 2026): every number the sample checked with its last status,
    // a hundred to a page, the whole sample in a few thousand pages. Each is noindex already (the Privacy Policy keeps
    // them out of search engines), and a crawler reading them all copies the sample number by number. The blocks list
    // and each block's own page, which carry the figures, stay open.
    '/uscis-receipt-blocks/*/numbers',
    // The sources switch's views (SourceSwitch.tsx): the same page with fewer figures showing, its canonical the bare
    // page. Google and Bing read * in a path.
    '/*?source=',
    // The embedded lookup asks DOL live on every query (under a daily cap per
    // embedding site), so its query variants are the same cost, and worse.
    '/embed/case-status?',
    // A pair of employers is a dynamic render per request, and the number of
    // pairs is the square of the employer count.
    '/perm-employers/compare?',
    // A search with a name in the address: every employer, firm and job page
    // links to one, each is the heaviest render the site has, and each names the
    // bare page as its canonical, so none can be indexed. On Oct 20 2026 crawlers
    // asked for about 18,000 of them in 16 hours (Applebot 8,842, ClaudeBot 5,167,
    // PerplexityBot 2,112, Google 143) while visitors met timeouts. The bare
    // pages stay open.
    '/case-search?',
    // The homepage box's answer (src/app/find/route.ts): a redirect per typed line, each reading the name index.
    '/find?',
    '/lca-cases?',
    '/pwd-cases?',
    // Reads searchParams, so every ?job= and page variant renders per request; each names the bare page canonical.
    '/sponsor-finder?',
    // The wage-level lookup's job and state variants: a render per request, the bare page canonical.
    '/tools/wage-levels?',
    // The USCIS decisions search with any filter: noindex with the bare page canonical, a render per request (one took
    // 7.6 s), and in the week to Dec 21 2026 the page refused most when the app filled, about 36,600 crawler loads on
    // Dec 20 alone. The bare page stays open.
    '/uscis-decisions?',
    // A saved case's private calendar address (convex/calendarFeeds.ts): never listed or indexed.
    '/cal/',
    // A filing day's list of cases (/perm-queue/2026-01/15): thousands of small pages,
    // each noindex. The month pages above them stay open.
    '/perm-queue/*/',
  ]

  // High-volume crawlers that bring this product NOTHING back. Human
  // pageviews are a small fraction of all requests; the rest is bots working
  // the sitemap. Search bots (Google, Bing, DuckDuckGo, Apple) and AI
  // bots (GPTBot, ClaudeBot, Perplexity, CCBot, ...) stay welcome: they are
  // the distribution strategy. Ahrefs stays: it is our own audit tool. The
  // ones below are SEO-index and scraper fleets whose data nobody here
  // consumes - each obeys robots.txt, and each can re-earn access the day
  // it is useful. Bytespider is not on it: it is ByteDance's AI-training
  // crawler, and the policy above says AI crawlers are welcome. robots.txt is
  // advisory, so this trims the polite high-volume tail rather than
  // "securing" anything.
  const freeloaders = [
    'SemrushBot',
    'MJ12bot',
    'DotBot',
    'BLEXBot',
    'PetalBot',
    'DataForSeoBot',
    'serpstatbot',
    'ZoominfoBot',
    'MegaIndex.ru',
    'Barkrowler',
    'SeekportBot',
  ]

  return {
    rules: [
      // Allow ALL crawlers on public content; block only authenticated/app routes.
      // AI crawlers are intentionally ALLOWED for discoverability (GEO): we WANT this
      // product surfaced in AI search/answers (ChatGPT, Claude, Perplexity, Gemini) and
      // in training corpora that feed them. Public pages are marketing/educational content
      // meant to be found; the actual app stays behind auth (authDisallow).
      // Covers search + training bots alike: GPTBot, ChatGPT-User, OAI-SearchBot,
      // ClaudeBot, anthropic-ai, Google-Extended, PerplexityBot, CCBot, Amazonbot, etc.
      {
        userAgent: '*',
        // The longer rule wins (RFC 9309, and Google and Bing both read it
        // that way), so these re-open public pages a prefix above would block.
        // '/api' blocked '/api-terms' until Oct 4 2026, and Search Console
        // listed it "indexed, though blocked by robots.txt".
        // robots-public-pages.test.ts checks every public page against this.
        allow: ['/', ...PUBLIC_UNDER_A_DISALLOW, ...DOCUMENTS_UNDER_A_DISALLOW],
        disallow: authDisallow,
      },
      ...freeloaders.map((bot) => ({ userAgent: bot, disallow: '/' })),
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
