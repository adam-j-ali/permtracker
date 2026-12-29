import { readFileSync } from "node:fs";
import { join } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ContentType, PostSummary } from "@/lib/content/types";
import type { BrowseBucket } from "@/lib/entityBrowse";

/**
 * What search engines and AI assistants read of the site's page lists, held word for word.
 *
 * Three outputs list the site's fixed pages, all from one record (src/lib/pageRecord.ts): the sitemap's pages.xml
 * (every address in order, its date source and its social card), llms.txt (every list, label and description) and
 * scripts/known-routes.json (the list the gates and the Search Console queue read). Each is compared byte for byte
 * with its file (the first two beside this test, the third the JSON itself) from fixed inputs: the data reads are
 * mocked, and each page's date is printed as the route it's read from ("at /about"), so the files don't move with git
 * or the database.
 *
 * A change that moves any of them (a page added, renamed, reordered or dropped, a description edited) fails here until
 * the files are rewritten: `pnpm vitest run src/app/__tests__/page-lists-unchanged.test.ts -u`, and the diff is what
 * Google and the assistants will see.
 */

vi.mock("@/lib/sentry", () => ({ captureError: vi.fn() }));

function post(type: ContentType, slug: string, date: string, updated?: string, image?: string): PostSummary {
  return {
    slug,
    type,
    meta: {
      title: `The ${type} post ${slug}`,
      description: `What the ${type} post ${slug} says.`,
      date,
      ...(updated ? { updated } : {}),
      ...(image ? { image } : {}),
      author: "PERM Tracker",
      tags: [],
      readingTime: "1 min read",
      published: true,
    },
  } as PostSummary;
}

const POSTS: PostSummary[] = [
  post("blog", "first-post", "2026-11-02", "2026-11-20", "/images/blog/first-post.jpg"),
  post("blog", "second-post", "2026-10-14"),
  post("guides", "a-guide", "2026-09-01", "2026-12-01", "/images/guides/a-guide.jpg"),
  post("changelog", "corrections", "2026-08-30", "2026-12-02"),
];

vi.mock("@/lib/content", () => ({
  getAllPosts: vi.fn(() => POSTS),
  latestPostDate: vi.fn(() => "2026-12-02"),
}));

// Each page's day as the route it's read from: what the sitemap asks, never the day git or the database answers.
vi.mock("@/lib/pageDates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pageDates")>()),
  pageDate: (route: string) => `at ${route}`,
  bulletinMonthDate: (newest: boolean) => (newest ? "bulletin newest" : "bulletin month"),
}));

vi.mock("@/lib/db/processingTimes", () => ({ getProcessingTimes: vi.fn(async () => ({ permAsOf: "2026-12-08" })) }));
vi.mock("@/lib/db/publicData", () => ({
  getDisclosureStats: vi.fn(async () => ({
    uniqueCases: 412345,
    sourceFiles: ["PERM_Disclosure_Data_FY2025.xlsx", "PERM_Disclosure_Data_FY2026_Q4.xlsx"],
    risk: { baseline: { denialRate: 4.1, decided: 398000 } },
    wageLadder: { p50: 145250.4 },
  })),
  countEntityRanks: vi.fn(async () => 0),
  getEntitySlugWindow: vi.fn(async () => []),
  countLiveOnlyRanks: vi.fn(async () => 0),
  getLiveOnlySlugWindow: vi.fn(async () => []),
  getFreshness: vi.fn(async () => ({ "perm-cases": { asOf: "2026-09-30" } })),
  getVisaBulletins: vi.fn(async () => [
    { bulletinMonth: "2026-11", finalAction: { EB2: { india: "2013-07-15" } }, datesForFiling: {} },
    { bulletinMonth: "2026-12", finalAction: { EB2: { india: "2013-08-01" }, EB3: { row: "2023-06-01" } }, datesForFiling: {} },
  ]),
}));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: vi.fn(async () => ({ month: "2025-04", asOf: "2026-12-08" })) }));
vi.mock("@/lib/convexStatic", () => ({
  queryStatic: vi.fn(async () => ({
    permAsOf: "2026-12-08",
    permQueues: [{ queue: "Analyst Review", priorityDate: "2025-04" }],
    permAverageDays: [{ calendarDays: 488, period: "Previous Month", month: "2026-11" }],
  })),
}));
vi.mock("@/lib/db/lcaCities", () => ({ lcaOnlyCities: vi.fn(async () => []) }));
vi.mock("@/lib/reviews/read", () => ({
  getSiteReviews: vi.fn(async () => ({
    rating: { value: "5.0", count: "1", best: "5", worst: "1" },
    reviews: [{ id: "r1", rating: 5, text: "Useful.", name: "Pat", date: "2026-11-20 15:00:00+00" }],
    live: true,
  })),
}));
vi.mock("@/lib/db/h1bRanks", () => ({
  getH1bSummary: vi.fn(async () => ({
    top: 100,
    years: [
      {
        fy: 2025,
        lcaThrough: "2025-09-30",
        uscisThrough: "2025-09-30",
        places: {
          US: { lcas: 10, lcaEmployers: 2, lcaTop10: 10, positions: 10, uscisAppr: 5, uscisEmployers: 2, uscisTop10: 5, uscisNew: 1 },
          TX: { lcas: 4, lcaEmployers: 1, lcaTop10: 4, positions: 4, uscisAppr: 0, uscisEmployers: 0, uscisTop10: 0, uscisNew: 0 },
        },
      },
    ],
  })),
}));
vi.mock("@/lib/db/firmRanks", () => ({
  getFirmRanksSummary: vi.fn(async () => ({
    programs: {
      perm: { years: { "2025": { through: "2025-09-30", places: { US: { filings: 10, firms: 2, top10: 10, unnamed: 1 }, CA: { filings: 4, firms: 1, top10: 4, unnamed: 0 } } } } },
      lca: { years: {} },
    },
  })),
}));
vi.mock("@/lib/db/socTitles", () => ({
  getSocTitlePages: vi.fn(async () => ({
    pageMin: 50,
    pages: [
      { slug: "software-engineer", title: "Software Engineer", filings: 207778, topSoc: "15-1252", topFilings: 187752 },
      { slug: "data-scientist", title: "Data Scientist", filings: 24660, topSoc: "15-2051", topFilings: 21247 },
    ],
  })),
}));
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleBlocks: vi.fn(async () => ({
    as_of: "2026-12-08",
    groups: [],
    by_block: {
      IOE09366: {
        "I-485": {
          counted: 3, walked_cases: 0, drawn_cases: 3, rest_unknown: false, rest_share: 1,
          groups: { approved: { count: 1, estimated: 1, share: 0.33, low: 0.06, high: 0.79 } },
        },
      },
      IOE09367: {},
    },
  })),
  getMixBlockTotals: vi.fn(async () => ({ EAC26123: 40, EAC26124: 5, IOE09366: 3 })),
  // One form the premium figures support, one they don't: llms.txt lists the first alone.
  getSamplePremium: vi.fn(async () => {
    const figures = (form: string, days: number) => ({
      form, receipts: 0, clocks: 0, watched: 0, acted: 0, stopped_for_evidence: 0, refunded: 0, set_apart: 0, open: 0,
      ever_stopped: 0, ever_restarted: 0, checks: [], refunds_now: { n: 0, oldest: null, median_days: null, over_a_year: 0 },
      periods: [{ days, watched: 0, acted: 0, low: null, high: null, open_past: 0 }],
    });
    return {
      as_of: "2026-12-08", window_from: "2026-11-25", floor: 30, slack: 5,
      forms: [
        {
          ...figures("I-129", 15),
          periods: [{ days: 15, watched: 100, acted: 96, low: 90, high: 98, open_past: 0, approved: 80, denied: 1, evidence: 15,
            missed: { n: 4, refunded: 1, decided: 2, evidence: 0, closed: 0, waiting: 2, median_days_past: 3 } }],
          decided_in: { cases: 400, decided: 300, days: 7, low: 6, high: 8 },
        },
        figures("I-765", 30),
      ],
    };
  }),
}));
vi.mock("@/lib/db/visaWaits", () => ({
  getVisaWaits: vi.fn(async () => ({
    readings: ["2026-12-18"],
    newest: [{ post: "Mumbai (Bombay)", visaClass: "B1/B2", measure: "next", waitText: "2 Months", kind: "value", amount: 2, unit: "month", bound: null, days: 60 }],
    history: [],
  })),
}));
vi.mock("@/lib/db/eoirCourts", () => ({
  getEoirCourts: vi.fn(async () => ({
    as_of: "2026-11-01",
    source: { page: "", url: "", bytes: 0, last_modified: "", folder: "" },
    fy: 2026,
    national: { pending: 10, received_by_fy: {}, completed_by_fy: {}, median_days: null, decisions: 0, outcomes: {}, in_absentia: null, represented_share: null, asylum: null },
    courts: [{ code: "MIA", name: "MIAMI, FLORIDA", city: "MIAMI", state: "FL", pending: 10, received_by_fy: {}, completed_by_fy: {}, median_days: null, outcomes: {}, in_absentia: null, represented_share: null, asylum: null }],
  })),
}));
vi.mock("@/lib/db/eoirJudges", () => ({
  getEoirJudges: vi.fn(async () => ({
    as_of: "2026-11-01",
    source: { page: "", url: "", bytes: 0, last_modified: "", folder: "" },
    fy: 2026,
    judges: [{ code: "AAD", name: "Diao, Anna", active: true, court: "MIA", decisions: 40, outcomes: { removal: 30, protection: 2, relief: 4, voluntary_departure: 2, terminated: 1, other: 1 }, in_absentia: 0.2, decisions_by_fy: { "2026": 40 } }],
  })),
}));
vi.mock("@/lib/db/consularPosts", () => ({
  getConsularIndex: vi.fn(async () => ({
    asOf: "2026-10-07",
    issuedFrom: "2025-03",
    issuedTo: "2026-02",
    posts: [{ key: "manila", slug: "manila", name: "Manila", now: null, issued: 30000, employment: 7523 }],
  })),
  getWorkPosts: vi.fn(async () => [{ key: "hyderabad", slug: "hyderabad", name: "Hyderabad" }]),
}));
vi.mock("@/lib/db/backlog", () => ({
  getBacklogCensus: vi.fn(async () => ({
    statuses: [],
    pending: 0,
    decided: 0,
    total: 20,
    months: [
      { month: "2025-03", total: 0, pending: 0, decided: 0, statuses: [] },
      { month: "2025-04", total: 12, pending: 12, decided: 0, statuses: [] },
      { month: "2025-05", total: 8, pending: 8, decided: 0, statuses: [] },
    ],
  })),
}));
vi.mock("@/lib/db/sweepCoverage", () => ({ getSweepCoverage: vi.fn(async () => ({ finishedOn: "2026-12-08" })) }));
vi.mock("@/lib/db/dateSources", () => ({ bulletinDay: vi.fn(async () => null), getDateSources: vi.fn(async () => ({})) }));
vi.mock("@/lib/db/capExempt", () => ({ getCapExempt: vi.fn(async () => null) }));
// Every letter has entries but X and Z, so the A to Z pages' place and an empty letter's absence are both held.
vi.mock("@/lib/db/entityBrowse", () => ({
  browseCounts: vi.fn(async () => {
    const { BROWSE_BUCKETS } = await import("@/lib/entityBrowse");
    return Object.fromEntries(BROWSE_BUCKETS.map((b) => [b, b === "x" || b === "z" ? 0 : 3])) as Record<BrowseBucket, number>;
  }),
}));

import { GET as llmsTxt } from "../llms.txt/route";
import { knownRoutes } from "@/lib/pageRecord";
import { pagesEntries, urlsetXml } from "@/lib/sitemap/build";

const V2 = join(__dirname, "..", "..", "..");

describe("the page lists search engines and assistants read", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("lists the sitemap's pages, in order, each with its date source and card", async () => {
    // One <url> a line, so a change reads as a line in the diff.
    const xml = urlsetXml(await pagesEntries()).replace(/<\/url>/g, "</url>\n").replace(/\n\n/g, "\n");
    await expect(xml).toMatchFileSnapshot("./__snapshots__/page-lists/sitemap-pages.xml");
  });

  it("writes llms.txt word for word", async () => {
    const text = await (await llmsTxt()).text();
    await expect(text).toMatchFileSnapshot("./__snapshots__/page-lists/llms.txt");
  });

  it("writes scripts/known-routes.json from the record", async () => {
    const previous = JSON.parse(readFileSync(join(V2, "scripts", "known-routes.json"), "utf8")) as string[];
    const known = `${JSON.stringify(knownRoutes(previous), null, 2)}\n`;
    // The file itself is the snapshot: it was this list's copy before the record wrote it.
    await expect(known).toMatchFileSnapshot("../../../scripts/known-routes.json");
  });
});
