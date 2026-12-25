import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { easternDay } from "@convex/lib/time";

/**
 * The guards on the route the change feed fetches from.
 *
 * Every case here is one item from the public-endpoint checklist in
 * v2/CLAUDE.md, and the window check is the one that is specific to this
 * route: the date is a cache key AND an indexed lookup, so an unbounded date
 * space lets a crawler mint one edge-cache entry and one database read per
 * value it invents. Bounding it is arithmetic and touches nothing.
 *
 * The cache header is asserted too, because it is not decoration here: a
 * settled day is immutable and a whole-day fetch is only affordable at one
 * Turso read per day per cache entry. Losing `s-maxage` would turn every
 * visitor into a database read and reproduce the August cost incident on a
 * smaller scale.
 */

const getChangeDay = vi.fn();
vi.mock("@/lib/db/changes", () => ({
  getChangeDay,
  DAY_ROW_CAP: 5000,
}));

const { GET } = await import("../route");
const { resetWholeListsForTests } = await import("@/lib/lists/wholeLists");
const { resetListViewsForTests } = await import("@/lib/lists/serveList");
const { LIST_ROWS, resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { failureFromResponse } = await import("@/lib/fetchFailure");

// The feed's days are Eastern: by UTC, "yesterday" is still today after 7 PM.
const today = easternDay();
const yesterday = addDaysToISO(today, -1);

/** An ask as the page sends it: `listPageUrl` always names the order, so a test that leaves it out gets the table's. */
function get(qs: string, ip?: string): Request {
  const page = /(^|&)sort=/.test(qs) ? qs : `${qs}&sort=employer&dir=asc`;
  return raw(page, ip);
}

/** An ask exactly as given. */
function raw(qs: string, ip?: string): Request {
  return new Request(`https://permtracker.app/api/case-changes?${qs}`, { headers: ip ? { "x-real-ip": ip } : {} });
}

/** A day holding `n` changes, employers A to Z backwards so the default order (employer, A to Z) is visible. */
function dayOf(date: string, n: number) {
  return {
    date,
    changes: Array.from({ length: n }, (_, i) => ({
      caseNumber: `G-100-25300-${String(100000 + i)}`,
      program: i % 3 === 0 ? "pwd" : "perm",
      observedOn: date,
      fromStatus: "ANALYST REVIEW",
      toStatus: i % 2 ? "DENIED" : "CERTIFIED",
      isFinal: true,
      employerName: `Employer ${String(n - i).padStart(4, "0")}`,
      employerSlug: null,
      jobTitle: "Analyst",
      filingDate: "2025-11-04",
    })),
    total: n,
    byProgram: { perm: n, pwd: 0, lca: 0 },
    transitions: [{ fromStatus: "ANALYST REVIEW", toStatus: "CERTIFIED", n }],
    expiriesExcluded: 0,
    bulkExcluded: 0,
  };
}

beforeEach(() => {
  resetWholeListsForTests();
  resetListViewsForTests();
  resetListPagingForTests();
  getChangeDay.mockReset();
  getChangeDay.mockResolvedValue({
    date: today,
    changes: [],
    total: 0,
    byProgram: { perm: 0, pwd: 0, lca: 0 },
    transitions: [],
    expiriesExcluded: 0,
    bulkExcluded: 0,
  });
});

describe("GET /api/case-changes", () => {
  it("refuses anything that is not exactly YYYY-MM-DD, before reading anything", async () => {
    for (const bad of ["", "2026-9-3", "2026/09/03", "yesterday", "2026-09-03'", "../../etc"]) {
      const res = await GET(get(`date=${encodeURIComponent(bad)}`));
      expect([bad, res.status]).toEqual([bad, 400]);
    }
    expect(getChangeDay).not.toHaveBeenCalled();
  });

  it("refuses a date outside the window the record can cover", async () => {
    // A shape-valid date is still a cache key and an indexed lookup. 400 rather
    // than an empty 200, so a typo does not mint an entry.
    const future = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    expect((await GET(get(`date=${future}`))).status).toBe(400);
    expect((await GET(get("date=1970-01-02"))).status).toBe(400);
    expect(getChangeDay).not.toHaveBeenCalled();
  });

  it("distinguishes a bad date from a day that simply holds nothing", async () => {
    // Every typo reading as the same failure is how a real outage hides.
    getChangeDay.mockResolvedValue(null);
    const res = await GET(get(`date=${yesterday}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows).toEqual([]);
    expect(body.day.total).toBe(0);
  });

  it("reads the whole day once, and answers one page of it, never more than 100 rows", async () => {
    getChangeDay.mockResolvedValue(dayOf(yesterday, 300));
    const body = await (await GET(get(`date=${yesterday}&limit=100000`))).json();
    expect(getChangeDay).toHaveBeenCalledWith(yesterday, 5000);
    expect(body.rows).toHaveLength(100);
    expect(body.matched).toBe(300);
    expect(body.all).toBe(300);
    expect(body.day.total).toBe(300);
    expect(body.day.transitions).toHaveLength(1);
    // The day's rows don't travel with its figures.
    expect(body.day.changes).toBeUndefined();
    // The default order is the table's: employer, A to Z.
    expect(body.rows[0].employerName).toBe("Employer 0001");

    await GET(get(`date=${yesterday}&offset=100&limit=100`));
    expect(getChangeDay).toHaveBeenCalledTimes(1);
    expect((await (await GET(get(`date=${yesterday}&limit=banana`))).json()).rows).toHaveLength(25);
  });

  it("searches, filters and sorts on the server, as the table did", async () => {
    getChangeDay.mockResolvedValue(dayOf(yesterday, 30));
    const body = await (
      await GET(get(`date=${yesterday}&q=G-100-25300-10001&f-to=DENIED&sort=case&dir=desc`))
    ).json();
    // 100010 to 100019 hold the words; the odd ones were denied.
    expect(body.rows.map((r: { caseNumber: string }) => r.caseNumber)).toEqual([
      "G-100-25300-100019",
      "G-100-25300-100017",
      "G-100-25300-100015",
      "G-100-25300-100013",
      "G-100-25300-100011",
    ]);
  });

  it("adds up a range's days, up to seven, and refuses more", async () => {
    getChangeDay.mockImplementation(async (d: string) => dayOf(d, 10));
    const days = Array.from({ length: 3 }, (_, i) => new Date(Date.now() - (i + 1) * 86_400_000).toISOString().slice(0, 10));
    const body = await (await GET(get(`dates=${days.join(",")}&limit=100`))).json();
    expect(body.matched).toBe(30);
    expect(body.day.date).toBe(days[0]);
    expect(body.day.since).toBe(days[2]);
    const eight = Array.from({ length: 8 }, (_, i) => new Date(Date.now() - (i + 1) * 86_400_000).toISOString().slice(0, 10));
    expect((await GET(get(`dates=${eight.join(",")}`))).status).toBe(400);
  });

  it("counts every page against the address and refuses past its rows", async () => {
    getChangeDay.mockResolvedValue(dayOf(yesterday, 300));
    for (let i = 0; i < LIST_ROWS.changes.hour / 100; i++) {
      expect((await GET(get(`date=${yesterday}&limit=100`, "203.0.113.90"))).status).toBe(200);
    }
    expect((await GET(get(`date=${yesterday}&limit=100`, "203.0.113.90"))).status).toBe(429);
  });

  it("tells a page opened before the route answered a page at a time to reload, and reads nothing for it", async () => {
    // A tab open since before Nov 30 2026 asks for the whole day, with no order, and reads the day's rows out of
    // `day.changes`. Handed today's figures, which carry no rows, its table threw "Cannot read properties of
    // undefined (reading 'length')". Its own failure line prints the route's sentence, so that is the answer.
    getChangeDay.mockResolvedValue(dayOf(yesterday, 300));
    const res = await GET(raw(`date=${yesterday}&limit=5000`));
    expect(res.status).toBe(410);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const failure = await failureFromResponse(res);
    expect(failure.message).toMatch(/^This page was updated after you opened it\. Reload it/);
    expect(getChangeDay).not.toHaveBeenCalled();
    // The whole day is never sent again, to that page or anyone else.
    expect(await res.json()).not.toHaveProperty("day");
  });

  it("caches a settled day hard and today's briefly", async () => {
    const settled = await GET(get(`date=${yesterday}`));
    expect(settled.headers.get("Cache-Control")).toContain("s-maxage=86400");

    // A past day cannot gain events. Today's can, so it may not be frozen for
    // a day: the sweep runs twice.
    const live = await GET(get(`date=${today}`));
    expect(live.headers.get("Cache-Control")).toContain("s-maxage=600");
  });

  it("keeps the evening's day open after the UTC date has moved on", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-23T02:30:00Z"), toFake: ["Date"] }); // 9:30 PM Eastern on the 22nd
    try {
      const evening = await GET(get("date=2026-12-22"));
      expect(evening.headers.get("Cache-Control")).toContain("s-maxage=600");
      const before = await GET(get("date=2026-12-21"));
      expect(before.headers.get("Cache-Control")).toContain("s-maxage=86400");
    } finally {
      vi.useRealTimers();
    }
  });
});
