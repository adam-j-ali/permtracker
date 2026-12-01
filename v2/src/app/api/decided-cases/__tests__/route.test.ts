import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The guards on the route the decided half of the day feed fetches from.
 *
 * Every case here is one item from the public-endpoint checklist in
 * v2/CLAUDE.md. Two are specific to this route.
 *
 * THE DATE PAIR IS A CACHE KEY AND AN INDEXED LOOKUP AT ONCE, so an unbounded
 * date space lets a crawler mint one edge-cache entry and one database read
 * per value it invents. The floor is arithmetic and touches nothing.
 *
 * A REFUSAL MUST NOT LOOK LIKE AN EMPTY DAY. `getDecidedFeed` refuses a range
 * too wide to serve, and that has to reach the caller as a 400. Returning 200
 * with no rows would make "too expensive" and "DOL decided nothing" the same
 * response, and every monitor would read the first as the second.
 */

const getDecidedFeed = vi.fn();
vi.mock("@/lib/db/decidedDays", async () => {
  // The pure half is real: `isIsoDate` is one of the guards under test, and a
  // mocked version would make the date validation cases vacuous.
  const pure = await vi.importActual<typeof import("@/lib/dateCoverage")>(
    "@/lib/dateCoverage",
  );
  return { ...pure, getDecidedFeed, DECIDED_ROW_CAP: 1000 };
});

const { GET } = await import("../route");
const { resetWholeListsForTests } = await import("@/lib/lists/wholeLists");
const { resetListViewsForTests } = await import("@/lib/lists/serveList");
const { LIST_ROWS, resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { failureFromResponse } = await import("@/lib/fetchFailure");

const today = new Date().toISOString().slice(0, 10);

/** An ask as the page sends it: `listPageUrl` always names the order, so a test that leaves it out gets the table's. */
function get(qs: string, ip?: string): Request {
  const page = /(^|&)sort=/.test(qs) ? qs : `${qs}&sort=decided&dir=desc`;
  return raw(page, ip);
}

/** An ask exactly as given. */
function raw(qs: string, ip?: string): Request {
  return new Request(`https://permtracker.app/api/decided-cases?${qs}`, { headers: ip ? { "x-real-ip": ip } : {} });
}

/** `n` decided cases, newest decision first, every third in Texas at a yearly wage of 100,000 plus its number. */
function decidedCases(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    caseNumber: `G-100-25300-${String(200000 + i)}`,
    program: "perm",
    decidedOn: `2025-03-${String(12 - (i % 10)).padStart(2, "0")}`,
    status: i % 4 === 0 ? "Denied" : "Certified",
    employerName: `Employer ${i}`,
    employerSlug: null,
    jobTitle: "Analyst",
    socCode: "15-1252",
    socTitle: "Software Developers",
    state: i % 3 === 0 ? "TX" : "CA",
    worksiteCity: "Austin",
    wage: 100_000 + i,
    wageUnit: null,
    attorneyName: null,
    attorneySlug: null,
    citizenship: null,
    visaClass: null,
    education: null,
    naics: null,
    filingDate: null,
  }));
}

function feed(over: Record<string, unknown> = {}) {
  return {
    range: { from: "2025-03-12", to: "2025-03-12" },
    cases: [],
    totals: { perm: 0, pwd: 0, lca: 0 },
    capped: false,
    refused: null,
    partial: null,
    ...over,
  };
}

beforeEach(() => {
  resetWholeListsForTests();
  resetListViewsForTests();
  resetListPagingForTests();
  getDecidedFeed.mockReset();
  getDecidedFeed.mockResolvedValue(feed());
});

describe("date validation", () => {
  it.each([
    ["no dates at all", ""],
    ["a shape that is not ISO", "from=12%2F03%2F2025"],
    ["a date that does not exist", "from=2025-02-30"],
    ["a month that does not exist", "from=2025-13-01"],
  ])("400s on %s", async (_label, qs) => {
    const r = await GET(get(qs));
    expect(r.status).toBe(400);
    expect(getDecidedFeed).not.toHaveBeenCalled();
  });

  it("400s when `to` precedes `from` rather than silently swapping them", async () => {
    const r = await GET(get("from=2025-03-12&to=2025-03-01"));
    expect(r.status).toBe(400);
    expect(getDecidedFeed).not.toHaveBeenCalled();
  });

  it("400s below the floor, which bounds the cache key space", async () => {
    const r = await GET(get("from=1999-01-01&to=1999-01-02"));
    expect(r.status).toBe(400);
    expect(getDecidedFeed).not.toHaveBeenCalled();
  });

  it("serves the record's first day: the floor sits below every day the page's date box offers", async () => {
    // The published record starts Oct 1 2007. Until Nov 11 2026 the floor was 2015-01-01 and every day before it
    // answered 400 on a page whose date box offered it.
    const res = await GET(get("from=2007-10-01&to=2007-10-01"));

    expect(res.status).toBe(200);
    expect(getDecidedFeed).toHaveBeenCalledTimes(1);
  });

  it("400s on a future date", async () => {
    const r = await GET(get("from=2099-01-01"));
    expect(r.status).toBe(400);
    expect(getDecidedFeed).not.toHaveBeenCalled();
  });

  it("treats a missing `to` as a single day", async () => {
    await GET(get("from=2025-03-12"));
    expect(getDecidedFeed).toHaveBeenCalledWith(
      expect.objectContaining({ range: { from: "2025-03-12", to: "2025-03-12" } }),
    );
  });

  it("accepts today, whose honest answer may be nothing yet", async () => {
    const r = await GET(get(`from=${today}`));
    expect(r.status).toBe(200);
  });
});

describe("filters are capped before they reach SQL", () => {
  it("drops an over-long value rather than passing it to a query", async () => {
    await GET(get(`from=2025-03-12&employer=${"a".repeat(500)}`));
    expect(getDecidedFeed.mock.calls[0]?.[0].narrow.employer).toBeUndefined();
  });

  it("drops a non-numeric or negative wage instead of sending NaN", async () => {
    await GET(get("from=2025-03-12&minWage=abc&maxWage=-5"));
    const narrow = getDecidedFeed.mock.calls[0]?.[0].narrow;
    expect([narrow.minWage, narrow.maxWage]).toEqual([undefined, undefined]);
  });

  it("keeps a real wage bound", async () => {
    await GET(get("from=2025-03-12&minWage=150000"));
    expect(getDecidedFeed.mock.calls[0]?.[0].narrow.minWage).toBe(150_000);
  });

  it("passes the PERM-only filters through, and drops a NAICS that isn't digits", async () => {
    await GET(get("from=2020-03-12&city=Seattle&naics=5415&citizenship=INDIA&visa=H-1B&education=Master%27s"));
    expect(getDecidedFeed.mock.calls[0][0].narrow).toMatchObject({
      city: "Seattle", naics: "5415", citizenship: "INDIA", visaClass: "H-1B", education: "Master's",
    });
    getDecidedFeed.mockClear();
    await GET(get("from=2020-03-12&naics=54%25"));
    expect(getDecidedFeed.mock.calls[0][0].narrow.naics).toBeUndefined();
  });

  it("ignores a program it does not recognise instead of querying a table", async () => {
    await GET(get("from=2025-03-12&program=perm&program=sqlinjection"));
    expect(getDecidedFeed.mock.calls[0]?.[0].programs).toEqual(["perm"]);
  });

  it("reads the feed at its own cap whatever the caller asks, and a page holds 100 rows at most", async () => {
    getDecidedFeed.mockResolvedValue(feed({ cases: decidedCases(300) }));
    const body = await (await GET(get("from=2025-03-12&limit=999999"))).json();
    expect(getDecidedFeed.mock.calls[0]?.[0].cap).toBe(1000);
    expect(body.rows).toHaveLength(100);
    expect(body.matched).toBe(300);
  });
});

describe("a refusal is distinguishable from an empty range", () => {
  it("400s when the feed refuses, with the reason in the body", async () => {
    getDecidedFeed.mockResolvedValue(feed({ refused: "too wide" }));
    const r = await GET(get("from=2024-01-01&to=2025-01-01&minWage=1"));
    expect(r.status).toBe(400);
    await expect(r.json()).resolves.toEqual({ error: "too wide" });
  });

  it("503s with a reason when the records can't be read, never an empty day", async () => {
    getDecidedFeed.mockRejectedValue(new Error("database query deadline"));
    const r = await GET(get("from=2025-03-12"));
    expect(r.status).toBe(503);
    expect(r.headers.get("cache-control")).toBe("no-store");
    await expect(r.json()).resolves.toMatchObject({ error: expect.stringMatching(/couldn't be read/) });
  });

  it("200s on a valid range that simply holds nothing", async () => {
    getDecidedFeed.mockResolvedValue(feed({ cases: [] }));
    const r = await GET(get("from=2025-03-12"));
    expect(r.status).toBe(200);
  });
});

describe("one page at a time (Nov 29 2026)", () => {
  it("answers one page with the feed's figures and the filter panel's options over every row", async () => {
    getDecidedFeed.mockResolvedValue(feed({ cases: decidedCases(120), totals: { perm: 120, pwd: 0, lca: 0 } }));
    const body = await (await GET(get("from=2025-03-03&to=2025-03-12"))).json();
    expect(body.rows).toHaveLength(50);
    expect(body.feed.totals.perm).toBe(120);
    expect(body.feed.cases).toBeUndefined();
    expect(body.decidedOptions.state).toEqual([
      { value: "CA", n: 80 },
      { value: "TX", n: 40 },
    ]);
    // Read once, kept: a second page reads nothing.
    await GET(get("from=2025-03-03&to=2025-03-12&offset=50&limit=50"));
    expect(getDecidedFeed).toHaveBeenCalledTimes(1);
  });

  it("filters with the panel's own rule, apart from the database's narrowing", async () => {
    getDecidedFeed.mockResolvedValue(feed({ cases: decidedCases(120) }));
    const body = await (
      await GET(get("from=2025-03-03&to=2025-03-12&d-state=TX&d-wmin=100100&f-status=Denied&sort=wage&dir=asc&limit=100"))
    ).json();
    // Texas is every third case, a denial every fourth: both every twelfth, from 108 (wage 100,108) on.
    expect(body.rows.map((r: { wage: number }) => r.wage)).toEqual([100_108]);
    // The panel's filters never reached the database read.
    expect(getDecidedFeed.mock.calls[0]?.[0].narrow.state).toBeUndefined();
  });

  it("tells a page opened before the route answered a page at a time to reload, and reads nothing for it", async () => {
    // A tab open since before Nov 30 2026 asks for the whole range (`limit=1000`, no order) and reads its rows out of
    // `feed.cases`, which today's figures don't carry, so its table threw on `.length`. Its own failure line prints
    // the route's sentence, so that is the answer.
    getDecidedFeed.mockResolvedValue(feed({ cases: decidedCases(300) }));
    const res = await GET(raw("from=2025-03-03&to=2025-03-12&limit=1000"));
    expect(res.status).toBe(410);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const failure = await failureFromResponse(res);
    expect(failure.message).toMatch(/^This page was updated after you opened it\. Reload it/);
    expect(getDecidedFeed).not.toHaveBeenCalled();
    expect(await res.json()).not.toHaveProperty("feed");
  });

  it("counts every page against the address and refuses past its rows", async () => {
    getDecidedFeed.mockResolvedValue(feed({ cases: decidedCases(300) }));
    for (let i = 0; i < LIST_ROWS.decidedFeed.hour / 100; i++) {
      expect((await GET(get("from=2025-03-12&limit=100", "203.0.113.91"))).status).toBe(200);
    }
    expect((await GET(get("from=2025-03-12&limit=100", "203.0.113.91"))).status).toBe(429);
  });
});

describe("cache headers", () => {
  it("caches a settled range hard, because a published file does not change", async () => {
    const r = await GET(get("from=2024-01-02&to=2024-01-03"));
    expect(r.headers.get("Cache-Control")).toContain("s-maxage=86400");
  });

  it("keeps a recent range short, because a new file can extend it", async () => {
    const r = await GET(get(`from=${today}&to=${today}`));
    expect(r.headers.get("Cache-Control")).toContain("s-maxage=3600");
  });
});
