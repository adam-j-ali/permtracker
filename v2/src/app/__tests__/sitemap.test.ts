import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import PAGE_DATES from "@/lib/sitemap/page-dates.json";
import { changed } from "@/lib/pageDates";
import type { PostSummary, ContentType } from "@/lib/content/types";

// Mock the content layer so we control which "posts" the sitemap sees without
// touching the filesystem MDX reader. The sitemap delegates everything to
// getAllPosts() so this is the only seam we need.
vi.mock("@/lib/content", () => ({
  getAllPosts: vi.fn(),
}));

// Mock sentry so the zero-posts captureError doesn't try to network out.
vi.mock("@/lib/sentry", () => ({
  captureError: vi.fn(),
}));

// The sitemap reads DOL's own as-of date for the pages that print DOL's figures (/perm-by-state), so the
// lastmod moves when DOL publishes rather than when an unrelated blog post
// ships. Mocked so the sitemap stays a pure function of its inputs; the
// data-unreachable paths are asserted explicitly below.
//
// These seams moved from Convex to Turso on 2026-08-25. They are mocked at
// the MODULE the sitemap imports rather than at the database client, because
// that is the boundary the sitemap actually depends on.
vi.mock("@/lib/db/processingTimes", () => ({
  getProcessingTimes: vi.fn(async () => ({ permAsOf: "2026-08-20" })),
}));
vi.mock("@/lib/db/publicData", () => ({
  getDisclosureStats: vi.fn(async () => null),
  // Drives how many child sitemaps the index lists.
  countEntityRanks: vi.fn(async (kind: string) =>
    kind === "employer" ? 600 : 200,
  ),
  // ONE chunk's slugs. The builder stopped fetching a whole kind and slicing
  // in JS on 2026-09-10 (fourteen employer chunks meant fourteen full-table
  // reads a day), so the seam this file mocks moved with it.
  getEntitySlugWindow: vi.fn(),
  // No published employer has a live change day by default: entries keep the template's date.
  getEmployerLiveChangedWindow: vi.fn(async () => new Map()),
  countPageworthy: vi.fn(async () => 0),
  // The live-only employer family. Zero by default so the older expectations
  // hold; the family test below arranges a corpus.
  countLiveOnlyRanks: vi.fn(async () => 0),
  getLiveOnlySlugWindow: vi.fn(async () => []),
  // DELIBERATELY a different date from the processing-times mock above. Entity
  // URLs must stamp from the quarterly DISCLOSURE corpus, not from DOL's
  // daily-moving processing-times figure, and two identical dates would let
  // that regression pass unnoticed.
  getFreshness: vi.fn(async () => ({
    "perm-cases": { asOf: "2026-06-30" },
  })),
  // One archived bulletin, so the `/visa-bulletin/<month>` family has a URL
  // for the coverage test below to find.
  // One category, so the category-by-country family has URLs to list.
  getVisaBulletins: vi.fn(async () => [
    { bulletinMonth: "2026-09", finalAction: { EB2: { india: "2014-01-01" } }, datesForFiling: {} },
  ]),
}));
// The `/perm-queue/<month>` pages are listed from the same census the hub
// builds its month strip from and the month route peeks before rendering.
// Mocked at that module; `beforeEach` arranges a census with one EMPTY month,
// because the route 404s an empty month and the sitemap must omit it.
// Cities with H-1B filings and no PERM page: none by default.
vi.mock("@/lib/db/lcaCities", () => ({ lcaOnlyCities: vi.fn(async () => []) }));
// The reviews page's day comes from Senja's list; read here, it would ask Senja over the network.
vi.mock("@/lib/reviews/read", () => ({
  getSiteReviews: vi.fn(async () => ({
    rating: { value: "5.0", count: "1", best: "5", worst: "1" },
    reviews: [{ id: "r1", rating: 5, text: "Useful.", name: "Pat", date: "2026-10-20 15:00:00+00" }],
    live: true,
  })),
}));
// The top H-1B employer state pages: one ranked state, so the family is listed.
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
      perm: { years: { "2025": { through: "2025-09-30", places: { US: { filings: 10, firms: 2, top10: 10, unnamed: 1 }, TX: { filings: 4, firms: 1, top10: 4, unnamed: 0 } } } } },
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
// The job title letter pages are rendered below to check every title the sitemap lists is a link on one; their
// provenance line reads the database and their pager is a client widget, neither of which decides what's listed.
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/ui/list-pages", () => ({ ListPages: () => null }));
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleNext: vi.fn(async () => ({
    as_of: "2026-12-24", from: "2026-11-23", days: 31, window: 90, floor: 30,
    entries: [{ form: null, status: "Case Was Received", moves: 400, timed: 0, next: [] }],
  })),
  getSampleBlocks: vi.fn(async () => ({
    as_of: "2026-11-25",
    groups: [],
    by_block: {
      IOE09366: { "I-485": { counted: 3, walked_cases: 0, drawn_cases: 3, rest_unknown: false, rest_share: 1,
        groups: { approved: { count: 1, estimated: 1, share: 0.33, low: 0.06, high: 0.79 } } } },
      IOE09367: {},
    },
  })),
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
vi.mock("@/lib/db/groups", () => ({
  GROUP_PATH: { city: "/perm-cities", industry: "/perm-industries", country: "/perm-countries" },
  listGroups: vi.fn(async (kind: string) => [
    { kind, slug: kind === "city" ? "seattle-wa" : kind === "industry" ? "541511" : "india", key: "k",
      label: "L", total: 30, certified: 20, denied: 5, withdrawn: 5, medianWage: null, fyFrom: 2016, fyTo: 2026 },
  ]),
}));
// The family of employers with no PERM record. Zero by default, like the
// live-only one; the family test below arranges a corpus.
vi.mock("@/lib/db/otherEmployers", () => ({
  countOtherEmployerRanks: vi.fn(async () => 0),
  getOtherEmployerSlugWindow: vi.fn(async () => []),
}));
vi.mock("@/lib/db/backlog", () => ({
  getBacklogCensus: vi.fn(),
}));
vi.mock("@/lib/db/pwdCases", () => ({
  getPwdSummary: vi.fn(async () => ({ byMonth: [{ month: "2026-09", total: 40, decided: 10, pending: 30 }], pending: 30 })),
  permScope: (s: unknown) => s,
}));
vi.mock("@/lib/db/sweepCoverage", () => ({
  getSweepCoverage: vi.fn(async () => ({ finishedOn: "2026-09-15" })),
}));
// The days the pages' figures last moved, the same reads the public layout makes: a page and its sitemap entry
// must carry one day, or the deploy's page check refuses the release.
vi.mock("@/lib/db/dateSources", () => ({
  bulletinDay: vi.fn(async () => null),
  getDateSources: vi.fn(async () => ({})),
}));
// The A-Z letter pages are listed from the same per-bucket counts the pages
// themselves render, so a letter with nothing in it is omitted here and
// noindexed there. Mocked at that module rather than at the database client,
// for the same reason as the seams above.
vi.mock("@/lib/db/entityBrowse", () => ({
  browseCounts: vi.fn(),
}));

/** Per-bucket counts with `empty` at zero and every other bucket populated. */
function bucketCounts(empty: string[] = []): Record<BrowseBucket, number> {
  return Object.fromEntries(
    BROWSE_BUCKETS.map((b) => [b, empty.includes(b) ? 0 : 10]),
  ) as Record<BrowseBucket, number>;
}

/**
 * A corpus of `sizes[kind]` ranked entities, served the way Turso serves it:
 * `countEntityRanks` answers the size and `getEntitySlugWindow` answers one
 * rank window. Arranging BOTH from one object is the point - a fixture where
 * the count and the windows disagree would let a builder that emits the wrong
 * number of chunks, or drops the last one, pass.
 */
function arrangeEntities(sizes: Record<string, number>) {
  const size = (kind: string) => sizes[kind] ?? 0;
  vi.mocked(countEntityRanks).mockImplementation(async (kind: string) =>
    size(kind),
  );
  vi.mocked(getEntitySlugWindow).mockImplementation(
    async (kind: string, chunk: number, per: number) => {
      const lo = chunk * per;
      const hi = Math.min(lo + per, size(kind));
      return Array.from({ length: Math.max(0, hi - lo) }, (_, i) =>
        `${kind}-${lo + i + 1}`,
      );
    },
  );
}

import { getAllPosts } from "@/lib/content";
import { getSiteReviews } from "@/lib/reviews/read";
import { captureError } from "@/lib/sentry";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { countEntityRanks, countLiveOnlyRanks, getEntitySlugWindow, getLiveOnlySlugWindow } from "@/lib/db/publicData";
import { browseCounts } from "@/lib/db/entityBrowse";
import { countOtherEmployerRanks, getOtherEmployerSlugWindow } from "@/lib/db/otherEmployers";
import { getBacklogCensus } from "@/lib/db/backlog";
import { getDateSources } from "@/lib/db/dateSources";
import { readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { BROWSE_BUCKETS, type BrowseBucket } from "@/lib/entityBrowse";
import { AUDIT_BUDGET, routeShape } from "@/lib/sitemap/audit";
import {
  auditEntries,
  ChunkNotListed,
  childNames,
  entityEntries,
  groupEntries,
  childDates,
  indexXml,
  liveEmployerEntries,
  pagesEntries,
  otherEmployerEntries,
  parseChildName,
  SITEMAP_CHUNK,
  urlsetXml,
} from "@/lib/sitemap/build";
import { render } from "@testing-library/react";
import { TitleLetterBody } from "@/components/soc/TitleBrowse";
import { revalidate } from "../sitemap.xml/route";
import { GET as childSitemap } from "../sitemaps/[name]/route";
import { GET as auditSitemap, revalidate as auditRevalidate } from "../sitemap-audit.xml/route";
import robots from "../robots";

/** The whole sitemap as one flat list, which is what the old tests asserted. */
async function sitemap() {
  const names = await childNames();
  const out = [];
  for (const n of names) {
    if (n === "pages") { out.push(...(await pagesEntries())); continue; }
    if (n === "groups") { out.push(...(await groupEntries())); continue; }
    const parsed = parseChildName(n)!;
    out.push(...(await entityEntries(parsed.kind, parsed.chunk)));
  }
  return out.map((e) => ({ url: e.url, lastModified: e.lastModified }));
}

/** A backlog census whose months carry the given totals; everything else empty. */
function queueCensus(months: [string, number][]) {
  return {
    statuses: [],
    pending: 0,
    decided: 0,
    total: months.reduce((a, [, n]) => a + n, 0),
    months: months.map(([month, total]) => ({
      month,
      total,
      pending: total,
      decided: 0,
      statuses: [],
    })),
  } as never;
}

function mkPost(
  slug: string,
  type: ContentType,
  date: string,
  updated?: string,
): PostSummary {
  return {
    slug,
    type,
    meta: {
      title: `${type} ${slug}`,
      description: "desc",
      date,
      ...(updated ? { updated } : {}),
      author: "PERM Tracker",
      tags: [],
      readingTime: "1 min read",
      published: true,
    },
  };
}

describe("sitemap.ts", () => {
  beforeEach(() => {
    // A healthy default. Below 500 total the sitemap now THROWS rather than
    // emit a truncated file, so every test that is not about that guard has
    // to start from a corpus that clears it.
    arrangeEntities({ employer: 600, attorney: 200, occupation: 200 });
    vi.mocked(getProcessingTimes).mockResolvedValue({
      permAsOf: "2026-08-20",
    } as never);
    vi.mocked(browseCounts).mockResolvedValue(bucketCounts());
    vi.mocked(getBacklogCensus).mockResolvedValue(queueCensus([
      ["2025-11", 5],
      ["2025-12", 3],
      ["2026-09", 0],
    ]));
    vi.clearAllMocks();
    // EVERY TEST ARRANGES ITS OWN LIVE-ONLY STATE. `vi.clearAllMocks()` clears
    // CALLS and keeps IMPLEMENTATIONS, so the 12,000-row arrangement in the
    // live-only test leaked into whatever ran next. In source order the count
    // and the window mock stayed a matched pair; under CI's `sequence.shuffle`
    // they came apart, a child got emitted for a window that returned nothing,
    // and the "0 rows" guard threw. CI was red from 2026-09-17 to 09-19 while
    // every local run passed. Reset both to the safe default here and let the
    // tests that care opt in.
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(0);
    vi.mocked(getLiveOnlySlugWindow).mockResolvedValue([]);
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(0);
    vi.mocked(getOtherEmployerSlugWindow).mockResolvedValue([]);
  });

  it("lists the cities that have an H-1B page and no PERM page", async () => {
    const { lcaOnlyCities } = await import("@/lib/db/lcaCities");
    vi.mocked(lcaOnlyCities).mockResolvedValueOnce([{ slug: "boise-id" }]);
    const urls = (await groupEntries()).map((e) => e.url);
    expect(urls).toContain("https://permtracker.app/perm-cities/boise-id");
    expect(urls).toContain("https://permtracker.app/perm-cities/seattle-wa");
  });

  it("fails the groups child on a failed read, so the last good one stays rather than a day of an empty list", async () => {
    const { listGroups } = await import("@/lib/db/groups");
    vi.mocked(listGroups).mockRejectedValueOnce(new Error("SERVER_ERROR: database is locked"));
    await expect(groupEntries()).rejects.toThrow(/locked/);
    const { lcaOnlyCities } = await import("@/lib/db/lcaCities");
    vi.mocked(lcaOnlyCities).mockRejectedValueOnce(new Error("fetch failed"));
    await expect(groupEntries()).rejects.toThrow(/fetch failed/);
  });

  it("dates a data-dated page by the same day the page prints: receipt blocks, consulates and refusals", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    // A day after every code date, so only the data can produce it.
    const day = "2099-01-02";
    vi.mocked(getDateSources).mockResolvedValue({ uscisSample: day, consular: day, refusals: day, wageCases: day });
    try {
      const entries = await sitemap();
      const byUrl = new Map(entries.map((e) => [e.url, e.lastModified]));
      for (const path of [
        "/uscis-receipt-blocks/IOE09366",
        "/uscis-receipt-blocks",
        "/consular-posts",
        "/consular-posts/manila",
        "/visa-refusals",
        "/wage-violations",
      ]) {
        expect(byUrl.get(`https://permtracker.app${path}`), path).toBe(day);
      }
    } finally {
      vi.mocked(getDateSources).mockResolvedValue({});
    }
  });

  it("lists every /perm-queue month holding a case, from the census, and OMITS an empty month (that page 404s)", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const entries = await sitemap();
    const byUrl = new Map(entries.map((e) => [e.url, e.lastModified]));
    // The later of the sweep's day and the month page's own last change.
    const monthPage = changed("/perm-queue/[month]");
    const expected = monthPage > "2026-09-15" ? monthPage : "2026-09-15";
    expect(byUrl.get("https://permtracker.app/perm-queue/2025-11")).toBe(expected);
    expect(byUrl.get("https://permtracker.app/perm-queue/2025-12")).toBe(expected);
    expect(byUrl.has("https://permtracker.app/perm-queue/2026-09")).toBe(false);
    // The hub is still there beside its children.
    expect(byUrl.has("https://permtracker.app/perm-queue")).toBe(true);
  });

  it("still builds, without month URLs, when the census read fails: a missing family is not a reason to lose the sitemap", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(getBacklogCensus).mockRejectedValue(new Error("turso down"));
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain("https://permtracker.app/perm-queue");
    expect(urls.filter((u) => u.startsWith("https://permtracker.app/perm-queue/"))).toEqual([]);
  });

  it("lists the live-only employers as their own child family, partitioned exactly by rank window", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const size = 12_000;
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(size);
    vi.mocked(getLiveOnlySlugWindow).mockImplementation(async (chunk: number, per: number) => {
      const lo = chunk * per;
      const hi = Math.min(lo + per, size);
      // Every third row has no date yet, so the fallback path is exercised
      // beside the per-page one.
      return Array.from({ length: Math.max(0, hi - lo) }, (_, i) => ({
        slug: `live-${lo + i + 1}`,
        lastChanged: (lo + i) % 3 === 2 ? null : `2099-08-${String(10 + ((lo + i) % 15)).padStart(2, "0")}`,
      }));
    });
    const names = await childNames();
    expect(names.filter((n) => n.startsWith("live-employer-"))).toEqual([
      "live-employer-1", "live-employer-2", "live-employer-3",
    ]);
    expect(parseChildName("live-employer-2")).toEqual({ kind: "live-employer", chunk: 1 });
    const all: string[] = [];
    for (const c of [0, 1, 2]) all.push(...(await liveEmployerEntries(c)).map((e) => e.url));
    expect(all).toHaveLength(size);
    expect(new Set(all).size).toBe(size);
    expect(all[0]).toBe("https://permtracker.app/perm-employers/live-1");
    expect(all[size - 1]).toBe("https://permtracker.app/perm-employers/live-12000");
    // LASTMOD IS PER PAGE: each URL carries the day that employer's page last
    // changed (or the template's day, when that's later: the page shows the
    // same, through employerOwnDate), and only an undated row falls back to
    // the sweep's finish date. It used to be the sweep date on every URL, a
    // nightly timestamp.
    const template = changed("/perm-employers/[slug]");
    const first = await liveEmployerEntries(0);
    expect(first[0]!.lastModified).toBe("2099-08-10");
    expect(first[1]!.lastModified).toBe("2099-08-11");
    expect(first[2]!.lastModified).toBe(template > "2026-09-15" ? template : "2026-09-15");
    expect(new Set(first.map((e) => e.lastModified)).size).toBeGreaterThan(2);
  });

  it("lists the job code finder and every title with a page, and none of them when the read fails", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const { getSocTitlePages } = await import("@/lib/db/socTitles");
    const paths = (await sitemap()).map((e) => new URL(e.url).pathname);
    expect(paths).toEqual(expect.arrayContaining(["/soc-codes", "/soc-codes/software-engineer", "/soc-codes/data-scientist"]));
    vi.mocked(getSocTitlePages).mockRejectedValueOnce(new Error("deadline"));
    const after = (await sitemap()).map((e) => new URL(e.url).pathname);
    // The A to Z's index is a page of its own and stays; the titles and their letters go with the read.
    expect(after.filter((p) => p.startsWith("/soc-codes/") && p !== "/soc-codes/browse")).toEqual([]);
    expect(after).toContain("/soc-codes");
  });

  it("links every job title it lists from a letter page it also lists (the A to Z hub, from the same doc)", async () => {
    // Ahrefs, Nov 21 2026: 3,713 of the 3,726 title pages had no link from any page it crawled. Titles shaped like
    // the real ones: a digit first, a key that dropped "Senior" (slug "associate-..."), a lower-case first word.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const { getSocTitlePages } = await import("@/lib/db/socTitles");
    const titles: Array<[string, string]> = [
      ["software-engineer", "Software Engineer"],
      ["associate-jc60-computer-systems-engineers-architects", "Senior Associate JC60 -Computer Systems Engineers/Architects"],
      ["35-3023-00-fast-food-and-counter-workers", "35-3023.00 Fast Food & Counter Workers"],
      ["statistician", "statistician"],
      ["rn", "RN"],
      ["yoga-instructor", "Yoga Instructor"],
      ...Array.from({ length: 30 }, (_, i): [string, string] => [`analyst-${i}`, `Analyst ${i}`]),
    ];
    const pages = titles.map(([slug, title], i) => ({ slug, title, filings: 5000 - i, topSoc: "15-1252", topFilings: 100 }));
    // The letter pages read the doc again, so this stands for the whole test and is put back after it: CI shuffles
    // the order, and a test after this one expects the module's own two titles.
    const own = vi.mocked(getSocTitlePages).getMockImplementation();
    vi.mocked(getSocTitlePages).mockResolvedValue({ pageMin: 50, pages });
    try {
      const paths = (await sitemap()).map((e) => new URL(e.url).pathname);
      const listed = paths.filter((p) => p.startsWith("/soc-codes/") && p.split("/").length === 3 && p !== "/soc-codes/browse");
      const letters = paths.filter((p) => p.startsWith("/soc-codes/browse/")).map((p) => p.slice("/soc-codes/browse/".length));
      expect(listed).toHaveLength(titles.length);
      expect(paths).toContain("/soc-codes/browse");
      const linked = new Set<string>();
      for (const letter of letters) {
        const { container, unmount } = render(await TitleLetterBody({ letter }));
        const here = [...container.querySelectorAll("#title-list a[href]")].map((a) => a.getAttribute("href") ?? "");
        // A letter the sitemap lists is never an empty page.
        expect(here.length, letter).toBeGreaterThan(0);
        for (const h of here) linked.add(h);
        unmount();
      }
      expect(listed.filter((p) => !linked.has(p))).toEqual([]);
      expect(letters).toEqual(expect.arrayContaining(["s", "0-9", "a", "r", "y"]));
      expect(letters).not.toContain("x");
    } finally {
      if (own) vi.mocked(getSocTitlePages).mockImplementation(own);
    }
  });

  it("lists NO live-only children when the nightly table cannot be read, and keeps the other families", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(countLiveOnlyRanks).mockRejectedValue(new Error("no such table: perm_live_only_index"));
    const names = await childNames();
    expect(names.some((n) => n.startsWith("live-employer-"))).toBe(false);
    expect(names).toContain("employer-1");
  });

  it("lists the employers with no PERM record as their own child family, every rank exactly once", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const size = SITEMAP_CHUNK + 7;
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(size);
    vi.mocked(getOtherEmployerSlugWindow).mockImplementation(async (chunk: number, per: number) => {
      const lo = chunk * per;
      const hi = Math.min(lo + per, size);
      return Array.from({ length: Math.max(0, hi - lo) }, (_, i) => ({
        slug: `farm-${lo + i + 1}`,
        lastChanged: (lo + i) % 2 ? null : "2099-04-10",
      }));
    });
    const names = await childNames();
    expect(names.filter((n) => n.startsWith("other-employer-"))).toEqual(["other-employer-1", "other-employer-2"]);
    expect(names.some((n) => n.startsWith("seasonal-employer-"))).toBe(false);
    expect(parseChildName("other-employer-2")).toEqual({ kind: "other-employer", chunk: 1 });
    // The family's Oct 3 name still answers the same window, for a crawler that read it then.
    expect(parseChildName("seasonal-employer-2")).toEqual({ kind: "other-employer", chunk: 1 });
    const all: string[] = [];
    for (const c of [0, 1]) all.push(...(await otherEmployerEntries(c)).map((e) => e.url));
    expect(all).toHaveLength(size);
    expect(new Set(all).size).toBe(size);
    expect(all[0]).toBe("https://permtracker.app/perm-employers/farm-1");
    const first = await otherEmployerEntries(0);
    expect(first[0]!.lastModified).toBe("2099-04-10");
    // An undated row falls back to a real date, never an empty lastmod.
    expect(first[1]!.lastModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("lists NO children for that family when its table cannot be read, and keeps the other families", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(countOtherEmployerRanks).mockRejectedValue(new Error("deadline"));
    const names = await childNames();
    expect(names.some((n) => n.startsWith("other-employer-"))).toBe(false);
    expect(names).toContain("employer-1");
  });

  it("every dynamic public segment has at least one URL in the sitemap (the class that hid the month pages)", async () => {
    // Walk the public app tree for `[param]` directories and require a URL
    // under each one's parent path. A generated family that nothing lists is
    // exactly how ~40 month pages went unadvertised for three weeks; this
    // reads the TREE rather than a hand-kept list so a new family cannot
    // slip past it. A family nested under another (`[month]/[day]`) is checked
    // too, with each `[param]` standing for any one segment. Deliberate
    // exclusions are named here with their reason.
    vi.mocked(getAllPosts).mockReturnValue([
      mkPost("a", "blog", "2026-01-01"),
      mkPost("g", "guides", "2026-01-01"),
      mkPost("c", "changelog", "2026-01-01"),
    ]);
    const root = join(process.cwd(), "src/app/(site)/(public)");
    const UNLISTED: Record<string, string> = {
      // Thousands of small noindex lists of one filing day's cases; robots.txt
      // keeps crawlers off them and the month pages carry the search value.
      "perm-queue/[month]/[day]": "filing-day pages",
      // One DOL day's decisions, a noindex list a person shares by its address; the PERM board is the page to find.
      "perm-updates/[day]": "decision-day pages",
      // Each block's list of checked receipt numbers: kept out of search engines, as the Privacy Policy says
      // ("Our sample of USCIS cases"); the block's own page carries the figures and is in the sitemap.
      "uscis-receipt-blocks/[block]/numbers": "a block's receipt-number lists",
      // A shared receipt month: the form's own page with that month marked, noindex and canonical to the form page,
      // which is in the sitemap.
      "uscis-processing-times/[form]/[month]": "shared receipt months",
    };
    // Every public page whose route has a dynamic segment, as its pattern ("perm-employers/[slug]"). Patterns,
    // not the folder above a [param]: a [param] segment at the root would have the whole site above it, which
    // every URL would "match" (Oct 28 2026).
    const families: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (name === "page.tsx") {
          const pattern = relative(root, dir).replace(/\\/g, "/").split("/").filter((seg) => !/^\(.+\)$/.test(seg)).join("/");
          if (pattern.includes("[")) families.push(pattern);
        }
      }
    };
    walk(root);
    expect(families.length).toBeGreaterThanOrEqual(10);
    // Every exclusion names a family that exists, so a stale one fails here.
    expect(Object.keys(UNLISTED).filter((f) => !families.includes(f))).toEqual([]);
    const paths = (await sitemap()).map((e) => new URL(e.url).pathname.split("/").filter(Boolean));
    // A URL is in a family when it has the pattern's length and each segment matches, a [param] matching any value.
    const under = (pattern: string, path: string[]) => {
      const want = pattern.split("/");
      return path.length === want.length && want.every((w, i) => /^\[.+\]$/.test(w) || w === path[i]);
    };
    const missing = [...new Set(families)].filter(
      (pattern) => !(pattern in UNLISTED) && !paths.some((path) => under(pattern, path)),
    );
    expect(missing).toEqual([]);
  });

  it("renews the index within the hour, so a load that changes a family's file count never lists a missing file for long", async () => {
    expect(revalidate).toBe(3600);
  });

  it("the article hubs' lastModified derives from the newest post's date or updated", async () => {
    vi.mocked(getAllPosts).mockReturnValue([
      // Dated past any page change, so the posts decide (a hub takes the later
      // of its newest post and its own last change).
      mkPost("first", "blog", "2099-01-01"),
      mkPost("second", "blog", "2099-02-15", "2099-03-04"),
      mkPost("third", "tutorials", "2099-01-20"),
    ]);
    const entries = await sitemap();
    const blog = entries.find((e) => e.url === "https://permtracker.app/blog");
    expect(blog).toBeDefined();
    // The second post has the most recent `updated` (2099-03-04) — that should win.
    expect(blog!.lastModified).toBe("2099-03-04");
  });

  it("lists each article's own header picture beside it", async () => {
    const withPicture = mkPost("pictured", "guides", "2026-10-01");
    withPicture.meta.image = "/images/content/heroes/guides/pictured.webp";
    vi.mocked(getAllPosts).mockReturnValue([withPicture, mkPost("bare", "guides", "2026-10-01")]);
    const entries = await pagesEntries();
    expect(entries.find((e) => e.url.endsWith("/guides/pictured"))?.images).toEqual([
      "https://permtracker.app/images/content/heroes/guides/pictured.webp",
    ]);
    expect(entries.find((e) => e.url.endsWith("/guides/bare"))?.images).toBeUndefined();
  });

  it("homepage lastModified follows the status sweep, whose figures lead it", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2099-01-01")]);
    const entries = await sitemap();
    // With the trailing slash since 2026-09-15: the form Google inspects and the canonical declares.
    const root = entries.find((e) => e.url === "https://permtracker.app/");
    expect(root).toBeDefined();
    const page = (PAGE_DATES as Record<string, string>)["/"]!;
    // The sweep is mocked to 2026-09-15; a newer post no longer dates the homepage.
    expect(root!.lastModified).toBe(page > "2026-09-15" ? page : "2026-09-15");
  });

  it("dates /reviews by its newest review once that's newer than the page's code", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(getSiteReviews).mockResolvedValueOnce({
      rating: { value: "4.0", count: "2", best: "5", worst: "1" },
      reviews: [
        { id: "new", rating: 4, text: "Useful.", name: "Pat", date: "2099-03-02 02:00:00+00" },
        { id: "old", rating: 4, text: "Useful.", name: "Sam", date: "2026-01-05 15:00:00+00" },
      ],
      live: true,
    });
    const entries = await sitemap();
    // 2:00 AM UTC on Mar 2 is still Mar 1 in Eastern time.
    expect(entries.find((e) => e.url === "https://permtracker.app/reviews")?.lastModified).toBe("2099-03-01");
  });

  it("does NOT include /login or /signup (they are noindex per their page metadata)", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).not.toContain("https://permtracker.app/login");
    expect(urls).not.toContain("https://permtracker.app/signup");
  });

  it("includes the standard public listing pages", async () => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const urls = new Set((await sitemap()).map((e) => e.url));
    for (const path of [
      "https://permtracker.app/",
      "https://permtracker.app/blog",
      "https://permtracker.app/guides",
      "https://permtracker.app/changelog",
      "https://permtracker.app/faq",
      "https://permtracker.app/calculators",
      "https://permtracker.app/methodology",
      "https://permtracker.app/contact",
      "https://permtracker.app/terms",
      "https://permtracker.app/privacy",
    ]) {
      expect(urls.has(path)).toBe(true);
    }
  });

  it("includes every calculator under /tools", async () => {
    // Arrange the mock here rather than inheriting it. `vi.clearAllMocks()`
    // clears calls but keeps implementations, so this test used to pass on the
    // previous test's `mockReturnValue` — which holds in source order and
    // breaks under `sequence.shuffle`, which this project turns on in CI
    // precisely to find order dependencies like this one. Reproduced with
    // `CI=1 vitest --sequence.seed=8`: getAllPosts() returned undefined and
    // sitemap.ts threw on `.length`.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    // A tool page that ships but never reaches the sitemap is invisible to
    // search, which is most of the reason these exist as separate URLs.
    const urls = (await sitemap()).map((e) => e.url);
    // The hub's old address answers 308 to /today: a redirect is never listed.
    expect(urls).not.toContain("https://permtracker.app/tools");
    expect(urls).toContain("https://permtracker.app/today");
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://permtracker.app/tools/perm-timeline-calculator",
        "https://permtracker.app/tools/pwd-calculator",
        "https://permtracker.app/tools/green-card-timeline",
        "https://permtracker.app/tools/i485-queue-position",
        "https://permtracker.app/tools/perm-deadline-calculator",
      ]),
    );
  });

  it("uses DOL's as-of date for the calculators that render live figures", async () => {
    // Arranges its own posts for the same reason as the test above.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    // Same reasoning as /perm-by-state: lastmod should move when the
    // numbers move, not when an unrelated blog post ships.
    const entries = await sitemap();
    const timeline = entries.find((e) => e.url.endsWith("/tools/perm-timeline-calculator"));
    const pwd = entries.find((e) => e.url.endsWith("/tools/pwd-calculator"));
    // The later of DOL's as-of and the page's own last change, never a post's date.
    const later = (route: string) => {
      const d = (PAGE_DATES as Record<string, string>)[route]!;
      return d > "2026-08-20" ? d : "2026-08-20";
    };
    expect(timeline?.lastModified).toBe(later("/tools/perm-timeline-calculator"));
    expect(pwd?.lastModified).toBe(later("/tools/pwd-calculator"));
  });

  it("emits per-slug URLs for every content type, changelog included", async () => {
    vi.mocked(getAllPosts).mockReturnValue([
      mkPost("blog-a", "blog", "2026-01-01"),
      mkPost("tutorial-a", "tutorials", "2026-01-02"),
      mkPost("guide-a", "guides", "2026-01-03"),
      mkPost("resource-a", "resources", "2026-01-04"),
      mkPost("changelog-a", "changelog", "2026-01-05"),
    ]);
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain("https://permtracker.app/blog/blog-a");
    expect(urls).toContain("https://permtracker.app/tutorials/tutorial-a");
    expect(urls).toContain("https://permtracker.app/guides/guide-a");
    expect(urls).toContain("https://permtracker.app/resources/resource-a");
    // Changelog entries DO have detail routes now. They were written months
    // ago and served a 404 the whole time, because the content type was
    // supported everywhere except the route itself.
    expect(urls).toContain("https://permtracker.app/changelog/changelog-a");
  });

  it("captureErrors when zero posts (build-time content failure should never be silent)", async () => {
    vi.mocked(getAllPosts).mockReturnValue([]);
    await sitemap();
    // Assert the SPECIFIC error rather than the call count. The default mock
    // returns no entities either, so the entity-loss guard fires in the same
    // run, and a toHaveBeenCalledOnce() here fails for a reason that has
    // nothing to do with what this test is named for.
    const messages = vi
      .mocked(captureError)
      .mock.calls.map((c) => (c[0] as Error).message);
    expect(messages.some((m) => /zero content posts/i.test(m))).toBe(true);
  });

  it("does not stamp the CLOCK on the hubs when the content read comes back empty", async () => {
    // The fallback here used to be `new Date().toISOString().split("T")[0]`,
    // which is wrong twice: it moves every day, so the homepage's lastmod
    // becomes a timestamp rather than a fact (Google discounts those), and
    // toISOString is UTC, so after ~8pm ET it stamps TOMORROW - a future
    // lastmod on the homepage, produced by a degraded build.
    vi.mocked(getAllPosts).mockReturnValue([]);
    const entries = await sitemap();
    const home = entries.find((e) => e.url === "https://permtracker.app/");
    expect(home).toBeDefined();

    // The homepage's own git date, a fact, which is today only on a day it
    // changed; asserting "not today" failed on exactly those days.
    const stamped = String(home!.lastModified);
    expect(stamped).toBe((PAGE_DATES as Record<string, string>)["/"]);
    // And never in the future, whichever day this test runs.
    const tomorrowUtc = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
    expect(stamped < tomorrowUtc).toBe(true);
  });

  it("REFUSES to emit when the entity read comes back nearly empty", async () => {
    // This is the defect that actually shipped. While Convex was disabled the
    // entity read failed on every build, this guard reported "0 entity URLs"
    // to Sentry, and the sitemap went out with 46 URLs anyway - telling Google
    // the site has 46 pages instead of 21,224. Reporting a 99.8% loss is not a
    // response to it.
    //
    // Throwing is the safer failure: on revalidation Next keeps serving the
    // last good sitemap, so a transient outage costs freshness instead of
    // every entity URL.
    arrangeEntities({ employer: 0, attorney: 0, occupation: 0 });
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    await expect(sitemap()).rejects.toThrow(/built with only 0 rows/i);
    const messages = vi
      .mocked(captureError)
      .mock.calls.map((c) => (c[0] as Error).message);
    // Still reported as well as refused: the build fails loudly AND the reason
    // reaches Sentry, because a failed build with no explanation is its own
    // kind of silence.
    expect(messages.some((m) => /built with only 0 rows/i.test(m))).toBe(true);
  });

  it("uses DOL's as-of date for a page that prints DOL's figures (/perm-by-state), not the newest post date", async () => {
    // It previously used latestPostDate, so the lastmod moved whenever an
    // unrelated blog post shipped and stayed put when DOL actually published.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const entry = (await sitemap()).find((e) =>
      e.url.endsWith("/perm-by-state"),
    );
    const page = (PAGE_DATES as Record<string, string>)["/perm-by-state"]!;
    expect(entry!.lastModified).toBe(page > "2026-08-20" ? page : "2026-08-20");
    expect(entry!.lastModified).not.toBe("2026-01-01");
  });

  it("still builds when the DISCLOSURE read fails: a stale lastmod is not a reason to fail", async () => {
    // Deliberately different from the entity case above, and the distinction
    // is the whole point. Losing one lastmod degrades a date; losing the
    // entity read drops 21,178 URLs. Only the second is worth failing over.
    vi.mocked(getProcessingTimes).mockRejectedValue(new Error("turso down"));
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const entries = await sitemap();
    expect(entries.length).toBeGreaterThan(0);
    expect(entries.some((e) => e.url.endsWith("/perm-by-state"))).toBe(true);
    // The PERM board carries the processing times (once /perm-processing-times), and its old address isn't listed.
    expect(entries.some((e) => e.url.endsWith("/perm-processing-times"))).toBe(false);
  });

  it("lists the A-Z browse index and every populated letter page", async () => {
    // The letter pages are what make 21,000 entity pages reachable by a
    // crawlable link at all: the hubs render a client-side table, so before
    // these existed /perm-employers served 54 anchors against 16,309 pages.
    // A sitemap entry does not create the link, but a letter page missing from
    // here is one that has to be discovered entirely by internal link.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const urls = new Set((await sitemap()).map((e) => e.url));

    for (const base of ["perm-employers", "perm-attorneys", "perm-wages"]) {
      expect(urls.has(`https://permtracker.app/${base}/browse`)).toBe(true);
      expect(urls.has(`https://permtracker.app/${base}/browse/a`)).toBe(true);
      expect(urls.has(`https://permtracker.app/${base}/browse/z`)).toBe(true);
      // The residue bucket is a URL like any other, and its slug is the one
      // most likely to be mangled by a path builder.
      expect(urls.has(`https://permtracker.app/${base}/browse/0-9`)).toBe(true);
    }
  });

  it("OMITS a letter with nothing in it, matching that page's own noindex", async () => {
    // No SOC title begins with X, Y or Z, so three occupation letters are
    // genuinely empty. Those pages set robots:{index:false}; advertising them
    // here would contradict their own directive and submit a page whose whole
    // content is "nothing here". The two halves are separate code, which is
    // exactly why this is asserted rather than assumed.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(browseCounts).mockImplementation(async (kind: string) =>
      kind === "occupation" ? bucketCounts(["x", "y", "z"]) : bucketCounts(),
    );
    const urls = new Set((await sitemap()).map((e) => e.url));

    expect(urls.has("https://permtracker.app/perm-wages/browse/x")).toBe(false);
    expect(urls.has("https://permtracker.app/perm-wages/browse/w")).toBe(true);
    // Only that kind loses them. An employer X page exists and must stay.
    expect(urls.has("https://permtracker.app/perm-employers/browse/x")).toBe(true);
  });

  it("still builds when the browse counts read fails: it costs one hop, not 21,000 URLs", async () => {
    // Deliberately different from the entity-loss guard, and the distinction
    // is the point. Losing the letter URLs means the detail pages are found
    // through their own children a crawl later; losing the entity read drops
    // every detail URL. Only the second is worth failing the build over.
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    vi.mocked(browseCounts).mockRejectedValue(new Error("turso down"));
    const urls = (await sitemap()).map((e) => e.url);

    expect(urls).toContain("https://permtracker.app/perm-employers");
    // The job title letters come from their own read (the title pages doc), which didn't fail.
    expect(urls.some((u) => u.includes("/browse/") && !u.includes("/soc-codes/browse/"))).toBe(false);
    const messages = vi
      .mocked(captureError)
      .mock.calls.map((c) => (c[0] as Error).message);
    expect(messages.some((m) => /turso down/i.test(m))).toBe(true);
  });

  it("lists EVERY entity, not just the head of each kind", async () => {
    // The seed on the index page is 250 rows; the sitemap must carry the whole
    // corpus. A sitemap built from the seed looks entirely healthy and hides
    // 16,000 pages from search.
    // Counts above the per-kind loss floor. The old fixture used 3 rows for
    // attorneys, which the summed guard tolerated and the per-kind guard
    // correctly does not: 3 law firms where there are 3,736 is exactly the
    // catastrophic read this now refuses to publish.
    arrangeEntities({ employer: 2500, attorney: 300, occupation: 200 });
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    const entries = await sitemap();
    // DETAIL URLs only. A bare `includes` also matched the A-Z letter pages
    // that now sit under the same prefix, which inflated this by 28 per kind -
    // and 28 extra URLs is exactly the shape of the truncation bug this test
    // was written to catch, so it has to count the thing it names.
    const STATIC_UNDER_PREFIX = ["browse", "compare", "under-review"];
    const count = (p: string) =>
      // ...and the static pages that live under an entity prefix.
      entries.filter((e) => e.url.includes(p) && !STATIC_UNDER_PREFIX.some((x) => e.url.includes(`${p}${x}`)))
        .length;

    expect(count("/perm-employers/")).toBe(2500);
    expect(count("/perm-attorneys/")).toBe(300);
    expect(count("/perm-wages/")).toBe(200);
    // The LAST row specifically, not just the total: a count alone cannot tell
    // a complete list from one that stopped early and was padded.
    expect(entries.some((e) => e.url.endsWith("/perm-employers/employer-2500"))).toBe(true);
  });
});

describe("sitemap index and chunking", () => {
  beforeEach(() => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01")]);
    // Arranged HERE too, not inherited from the block above. `pagesEntries()`
    // reads the browse counts, and a bare `vi.fn()` returns undefined, so
    // `browseCounts(...).catch` threw. It passed in source order (the other
    // describe's beforeEach had already run) and went red under
    // `sequence.shuffle`, which CI turns on for exactly this. Reproduced with
    // `CI=1 vitest --sequence.seed=17`.
    vi.mocked(browseCounts).mockResolvedValue(bucketCounts());
    // The two extra employer families too. A test in the block above leaves `countOtherEmployerRanks` rejecting
    // ("deadline"), and clearAllMocks keeps implementations: shuffled ahead of this block, it made the index record
    // a failed count here, and the test that asserts nothing was recorded went red on CI (Nov 10 2026).
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(0);
    vi.mocked(getLiveOnlySlugWindow).mockResolvedValue([]);
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(0);
    vi.mocked(getOtherEmployerSlugWindow).mockResolvedValue([]);
  });

  it("chunks a kind into children of at most SITEMAP_CHUNK URLs", async () => {
    // 16,305 employers is what production actually holds.
    vi.mocked(countEntityRanks).mockImplementation(async (kind: string) =>
      kind === "employer" ? 16305 : kind === "attorney" ? 3736 : 1137,
    );
    const names = await childNames();
    expect(names[0]).toBe("pages");
    // ceil(16305/5000) = 4, and the smaller kinds fit in one each.
    expect(names.filter((n) => n.startsWith("employer-"))).toHaveLength(4);
    expect(names.filter((n) => n.startsWith("attorney-"))).toHaveLength(1);
    expect(names.filter((n) => n.startsWith("occupation-"))).toHaveLength(1);
  });

  it("always lists at least one child per kind, even at zero", async () => {
    // A kind that reads as empty must still HAVE a child URL: the child then
    // throws and Next serves the last good copy. Omitting it from the index
    // would quietly retire a whole section instead.
    vi.mocked(countEntityRanks).mockResolvedValue(0);
    const names = await childNames();
    for (const k of ["employer", "attorney", "occupation"]) {
      expect(names.filter((n) => n.startsWith(`${k}-`))).toHaveLength(1);
    }
  });

  it("a chunk past the last listed one is not listed, and isn't reported as a failed read", async () => {
    // Oct 12 2026: employer-16.xml, one past the 15 listed, answered 500 and paged Sentry.
    vi.mocked(countEntityRanks).mockResolvedValue(70985);
    vi.mocked(getEntitySlugWindow).mockResolvedValue([]);
    vi.mocked(captureError).mockClear();
    expect((await childNames()).filter((n) => n.startsWith("employer-"))).toHaveLength(15);
    await expect(entityEntries("employer", 15)).rejects.toBeInstanceOf(ChunkNotListed);
    expect(captureError).not.toHaveBeenCalled();

    // A LISTED chunk that comes back empty is still a failed read, and loud.
    await expect(entityEntries("employer", 14)).rejects.not.toBeInstanceOf(ChunkNotListed);
    expect(captureError).toHaveBeenCalledTimes(1);

    // So is any empty chunk when the count itself can't be read.
    vi.mocked(countEntityRanks).mockRejectedValue(new Error("read failed"));
    await expect(entityEntries("employer", 15)).rejects.not.toBeInstanceOf(ChunkNotListed);

    vi.mocked(countLiveOnlyRanks).mockResolvedValue(22000);
    vi.mocked(getLiveOnlySlugWindow).mockResolvedValue([]);
    await expect(liveEmployerEntries(5)).rejects.toBeInstanceOf(ChunkNotListed);

    // Nov 20 2026: the morning check read live-employer-5.xml from the hour-cached index after the live-only count
    // had dropped to four chunks, and the child answered 404. The chunk just past the end, which a lagging index can
    // still name, answers a valid empty urlset cached briefly; anything further is still a 404.
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(20000);
    const justPast = await liveEmployerEntries(4).catch((e: unknown) => e);
    expect(justPast).toBeInstanceOf(ChunkNotListed);
    expect((justPast as ChunkNotListed).justPast).toBe(true);
    const farther = await liveEmployerEntries(6).catch((e: unknown) => e);
    expect((farther as ChunkNotListed).justPast).toBe(false);
    const res = await childSitemap(new Request("https://permtracker.app/sitemaps/live-employer-5.xml"), {
      params: Promise.resolve({ name: "live-employer-5.xml" }),
    });
    expect(res.status).toBe(200);
    expect(await res.text()).toMatch(/<urlset[^>]*>\s*<\/urlset>|<urlset[^>]*\/>/);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=3600");
    await expect(
      childSitemap(new Request("https://permtracker.app/sitemaps/live-employer-7.xml"), {
        params: Promise.resolve({ name: "live-employer-7.xml" }),
      }),
    ).rejects.toThrow();
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(200000);
    vi.mocked(getOtherEmployerSlugWindow).mockResolvedValue([]);
    await expect(otherEmployerEntries(40)).rejects.toBeInstanceOf(ChunkNotListed);

    // Put back the file's defaults: clearAllMocks keeps implementations, and
    // CI shuffles test order.
    arrangeEntities({ employer: 600, attorney: 200, occupation: 200 });
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(0);
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(0);
  });

  it("parses child names and refuses anything else", async () => {
    expect(parseChildName("employer-1")).toEqual({ kind: "employer", chunk: 0 });
    expect(parseChildName("occupation-3")).toEqual({ kind: "occupation", chunk: 2 });
    for (const bad of ["pages", "employer", "employer-0x", "../../etc", "employer-99999"]) {
      expect(parseChildName(bad)).toBeNull();
    }
  });

  it("emits a sitemapindex, not a urlset", async () => {
    vi.mocked(countEntityRanks).mockResolvedValue(100);
    const xml = indexXml(await childNames(), { pages: "2026-08-20" });
    expect(xml).toContain("<sitemapindex");
    expect(xml).not.toContain("<urlset");
    // Children must be absolute URLs, and at or below the index's directory.
    expect(xml).toContain("https://permtracker.app/sitemaps/pages.xml");
  });

  it("gives each child its own day, and none where the day isn't known", async () => {
    // One shared day on every child said nothing about which had changed.
    const xml = indexXml(["pages", "groups", "employer-3", "other-employer-1"], { pages: "2026-12-24", groups: "2026-10-02", employer: "" });
    expect(xml).toContain("/sitemaps/pages.xml</loc><lastmod>2026-12-24</lastmod>");
    expect(xml).toContain("/sitemaps/groups.xml</loc><lastmod>2026-10-02</lastmod>");
    expect(xml).toContain("/sitemaps/employer-3.xml</loc></sitemap>");
    expect(xml).toContain("/sitemaps/other-employer-1.xml</loc></sitemap>");
  });

  it("dates the page list by its newest page", async () => {
    const entry = (lastModified: string) => ({ url: "https://permtracker.app/x", lastModified });
    const dates = await childDates([entry("2026-11-02"), entry("2026-12-24"), entry("2026-01-05")]);
    expect(dates.pages).toBe("2026-12-24");
    expect(dates).not.toHaveProperty("employer");
    expect(await childDates([])).not.toHaveProperty("pages");
  });

  it("escapes XML in a slug rather than emitting broken markup", () => {
    const xml = urlsetXml([{ url: "https://x.test/a?b=1&c=2", lastModified: "2026-01-01" }]);
    expect(xml).toContain("a?b=1&amp;c=2");
    expect(xml).not.toContain("&c=2");
  });

  it("escapes both quote marks, which close an attribute (CodeQL, Oct 29 2026)", () => {
    const xml = urlsetXml([{ url: `https://x.test/a"b'c`, lastModified: "2026-01-01" }]);
    expect(xml).toContain("a&quot;b&apos;c");
    expect(xml).not.toMatch(/a"b/);
  });

  it("does not emit changefreq or priority", async () => {
    // Google's docs: "Google ignores <priority> and <changefreq> values."
    // Bing said the same in July 2025. Measured at 115 bytes per URL, which is
    // a bare loc+lastmod; this keeps it that way.
    const xml = urlsetXml(await pagesEntries());
    expect(xml).not.toContain("changefreq");
    expect(xml).not.toContain("<priority>");
  });
});

describe("entity lastmod tracks the corpus, not the daily figure", () => {
  beforeEach(() => {
    // Arranged in this block's own beforeEach: vi.clearAllMocks() keeps
    // implementations but CI shuffles test order, so inheriting another
    // describe's arrangement is the order-dependency this file already got
    // caught by once.
    arrangeEntities({ employer: 600, attorney: 200, occupation: 200 });
    vi.mocked(browseCounts).mockResolvedValue(bucketCounts());
  });

  it("gives each chunk its own slice, covering every rank exactly once", async () => {
    // THE CHUNK ARGUMENT WAS UNTESTED UNTIL THIS EXISTED, and it is new: the
    // builder used to fetch a whole kind and `.slice()` in JS, so paging was
    // arithmetic on an array it already held. It is a rank window in SQL now,
    // and a builder that passed a constant 0 - the obvious way to get this
    // wrong - shipped fifteen identical employer files listing the same 5,000
    // URLs, with 66,000 entities absent. Probed: every fixture in this file
    // held fewer rows than one chunk, so that mutation passed 23/23.
    const per = SITEMAP_CHUNK;
    arrangeEntities({ employer: per * 2 + 7, attorney: 10, occupation: 10 });

    const chunks = await Promise.all([
      entityEntries("employer", 0),
      entityEntries("employer", 1),
      entityEntries("employer", 2),
    ]);
    expect(chunks.map((c) => c.length)).toEqual([per, per, 7]);

    // Union covers every rank, and no URL appears in two files. A sitemap
    // that repeats a URL across children is not merely wasteful: it is the
    // exact artefact a constant-chunk bug produces, and it looks fine in any
    // single file.
    const urls = chunks.flat().map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain(`https://permtracker.app/perm-employers/employer-1`);
    expect(urls).toContain(`https://permtracker.app/perm-employers/employer-${per + 1}`);
    expect(urls).toContain(`https://permtracker.app/perm-employers/employer-${per * 2 + 7}`);
  });

  it("stamps entity URLs with the disclosure as-of, never the processing-times one", async () => {
    // The two mocks carry different dates on purpose. permAsOf() returns DOL's
    // PROCESSING-TIMES stamp, which moves daily; entity pages render the
    // QUARTERLY corpus. Before this fix every one of ~20,960 entity URLs
    // restamped every day for data that changes four times a year, which is a
    // lastmod Google discounts - and discounting it costs recrawl priority on
    // exactly the pages whose numbers actually did move.
    //
    // Since Oct 17 2026 the template's own day counts too (pageDate, the day
    // the page shows): a redesign changes every entity page, and the corpus
    // date alone would say it hadn't.
    const template = changed("/perm-employers/[slug]");
    const expected = template > "2026-06-30" ? template : "2026-06-30";
    const entries = await entityEntries("employer", 0);
    expect(entries.length).toBeGreaterThan(0);
    for (const e of entries) {
      expect(e.lastModified).toBe(expected);
      if (expected !== "2026-08-20") expect(e.lastModified).not.toBe("2026-08-20");
    }
  });
});

describe("the Site Audit list (/sitemap-audit.xml)", () => {
  const live = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `live-${i + 1}`, lastChanged: "2026-11-01" }));
  const other = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `other-${i + 1}`, lastChanged: "2026-11-01" }));
  beforeEach(() => {
    vi.mocked(getAllPosts).mockReturnValue([mkPost("a", "blog", "2026-01-01"), mkPost("g", "guide", "2026-01-01")]);
    vi.mocked(browseCounts).mockResolvedValue(bucketCounts());
    arrangeEntities({ employer: 6000, attorney: 300, occupation: 200 });
    // Every family the index can list, the two nightly employer families included.
    vi.mocked(countLiveOnlyRanks).mockResolvedValue(150);
    vi.mocked(getLiveOnlySlugWindow).mockImplementation(async (chunk: number) => (chunk === 0 ? live(150) : []));
    vi.mocked(countOtherEmployerRanks).mockResolvedValue(120);
    vi.mocked(getOtherEmployerSlugWindow).mockImplementation(async (chunk: number) => (chunk === 0 ? other(120) : []));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Every URL each child of the main sitemap lists, by family (`employer-2` is the employer family). */
  async function mainSitemapFamilies(): Promise<Map<string, string[]>> {
    const out = new Map<string, string[]>();
    for (const name of await childNames()) {
      const res = await childSitemap(new Request(`https://permtracker.app/sitemaps/${name}.xml`), {
        params: Promise.resolve({ name: `${name}.xml` }),
      });
      const urls = [...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
      const family = name.replace(/-\d+$/, "");
      out.set(family, [...(out.get(family) ?? []), ...urls]);
    }
    return out;
  }

  it("fits a weekly crawl inside the free credits, with the homepage and one page of each kind", async () => {
    const urls = (await auditEntries()).map((e) => e.url);
    expect(urls.length).toBeLessThanOrEqual(AUDIT_BUDGET);
    expect(new Set(urls).size).toBe(urls.length);
    const home = (await pagesEntries()).find((e) => /^https:\/\/permtracker\.app\/?$/.test(e.url))!;
    expect(urls).toContain(home.url);
    expect(urls).toContain("https://permtracker.app/perm-employers/employer-1");
    expect(urls).toContain("https://permtracker.app/perm-attorneys/attorney-1");
    expect(urls).toContain("https://permtracker.app/perm-wages/occupation-1");
  });

  it("takes pages from every family the main sitemap lists, and every template in it", async () => {
    const families = await mainSitemapFamilies();
    // Control: the arranged sitemap holds the seven families, or this proves nothing.
    expect([...families.keys()].sort()).toEqual(
      ["attorney", "employer", "groups", "live-employer", "occupation", "other-employer", "pages"],
    );
    const audit = new Set((await auditEntries()).map((e) => e.url));
    for (const [family, urls] of families) {
      expect(urls.some((u) => audit.has(u)), `no page of the ${family} family`).toBe(true);
    }
    const shape = (u: string) => routeShape(u.slice("https://permtracker.app".length) || "/");
    const missing = [...new Set([...families.values()].flat().map(shape))].filter(
      (s) => ![...audit].some((u) => shape(u) === s),
    );
    expect(missing).toEqual([]);
  });

  it("is the same list on every run, whatever the week", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.UTC(2026, 10, 20, 12));
    const first = (await auditEntries()).map((e) => e.url);
    vi.setSystemTime(Date.UTC(2026, 11, 11, 12));
    const later = (await auditEntries()).map((e) => e.url);
    expect(first.length).toBeGreaterThan(100);
    expect(later).toEqual(first);
  });

  it("keeps each page's own lastmod", async () => {
    const pages = new Map((await pagesEntries()).map((e) => [e.url, e.lastModified]));
    for (const e of await auditEntries()) {
      if (pages.has(e.url)) expect(e.lastModified).toBe(pages.get(e.url));
    }
  });

  it("still builds when one family can't be read, and reports it", async () => {
    vi.mocked(getEntitySlugWindow).mockImplementation(async (kind: string) => {
      if (kind === "attorney") throw new Error("read failed");
      return [`${kind}-1`, ...Array.from({ length: 199 }, (_, i) => `${kind}-${i + 2}`)];
    });
    vi.mocked(captureError).mockClear();
    const urls = (await auditEntries()).map((e) => e.url);
    expect(urls).toContain("https://permtracker.app/perm-employers/employer-1");
    expect(urls.some((u) => u.includes("/perm-attorneys/attorney-"))).toBe(false);
    expect(captureError).toHaveBeenCalled();
  });

  it("answers at /sitemap-audit.xml as an ordinary urlset", async () => {
    const res = await auditSitemap();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/xml");
    const xml = await res.text();
    expect(xml).toContain("<urlset");
    const count = (xml.match(/<loc>/g) ?? []).length;
    expect(count).toBeGreaterThan(100);
    expect(count).toBeLessThanOrEqual(AUDIT_BUDGET);
    expect(auditRevalidate).toBe(86400);
  });

  it("answers the same list at its first address, /sitemaps/audit.xml", async () => {
    const old = await childSitemap(new Request("https://permtracker.app/sitemaps/audit.xml"), {
      params: Promise.resolve({ name: "audit.xml" }),
    });
    expect(await old.text()).toBe(await (await auditSitemap()).text());
  });

  it("is listed in neither the sitemap index nor robots.txt, so search engines don't read it as the site's map", async () => {
    expect(await childNames()).not.toContain("audit");
    expect(parseChildName("audit")).toBeNull();
    expect(robots().sitemap).toBe("https://permtracker.app/sitemap.xml");
  });
});
