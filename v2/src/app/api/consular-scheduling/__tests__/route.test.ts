import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One consulate's interview scheduling, State's updates of it by kind of case, for the case page's own interview
 * estimate: a checked post, a named miss, and a failed read said as one. Aggregates only: it takes no case data.
 */

const getPostDetail = vi.fn();
const getPostSummary = vi.fn();
vi.mock("@/lib/db/consularPosts", () => ({ getPostDetail }));
vi.mock("@/lib/db/reportedSummary", () => ({ getPostSummary }));

const getVisaHolds = vi.fn();
vi.mock("@/lib/db/visaHolds", () => ({ getVisaHolds }));

const route = await import("../route");
const get = (q: string) => route.GET(new Request(`https://permtracker.app/api/consular-scheduling?${q}`));

const cells = (employment: string | null) => ({
  employment: { printed: employment ?? "", month: employment },
  family: { printed: "", month: null },
  immediate: { printed: "", month: null },
});

describe("GET /api/consular-scheduling", () => {
  beforeEach(() => {
    getPostDetail.mockReset();
    getPostSummary.mockReset().mockResolvedValue(null);
    getVisaHolds.mockReset().mockResolvedValue(null);
  });

  it("brings what people reported at that consulate, and answers without it when it can't be read", async () => {
    getPostDetail.mockResolvedValue({ key: "mumbai", slug: "mumbai", name: "Mumbai", history: [] });
    const step = (id: string, median: number | null, n: number) => ({ id, label: "", group: "consular", verified: false, n, windowDays: 365, median, p25: median && median - 20, p75: median && median + 30, before: null, allTime: n, months: [] });
    getPostSummary.mockResolvedValue({ today: "2026-12-14", cases: 40, steps: [step("nvc-interview", 120, 31), step("consular-visa", null, 2)] });
    const body = await (await get("post=mumbai")).json();
    expect(getPostSummary).toHaveBeenCalledWith("mumbai");
    expect(body.reported).toEqual({ interview: { n: 31, median: 120, p25: 100, p75: 150, windowDays: 365 }, visa: null });
    getPostSummary.mockRejectedValue(new Error("down"));
    const without = await get("post=mumbai");
    expect(without.status).toBe(200);
    expect((await without.json()).reported).toBeNull();
  });

  it("words that consulate's 221(g) reports, everyone's where too few reported it there, and nothing before the load", async () => {
    getPostDetail.mockResolvedValue({ key: "mumbai", slug: "mumbai", name: "Mumbai", history: [] });
    const figures = { people: 40, approved: 20, approvedMedian: 25, median: null, byDay: [{ day: 60, share: 0.5 }] };
    const doc = (post: unknown[]) => ({ ...figures, asOf: "2026-12-22", since: "2025-01-01", floor: 5, passport: null, groups: { visa: [], post, reason: [] } });
    expect((await (await get("post=mumbai")).json()).hold).toBeNull();
    getVisaHolds.mockResolvedValue(doc([{ id: "mumbai", ...figures, people: 12, approved: 8, approvedMedian: 30 }]));
    expect((await (await get("post=mumbai")).json()).hold).toContain("12 people reported a 221(g) at this consulate");
    getVisaHolds.mockResolvedValue(doc([]));
    expect((await (await get("post=mumbai")).json()).hold).toContain("Half of the people whose visa was approved after a 221(g) had it within 25 days");
  });

  it("refuses a post that isn't a page's address with 400 and reads nothing", async () => {
    expect((await get("post=Mumbai%20India")).status).toBe(400);
    expect((await get("")).status).toBe(400);
    expect(getPostDetail).not.toHaveBeenCalled();
  });

  it("answers a post the site doesn't list with 404", async () => {
    getPostDetail.mockResolvedValue(null);
    expect((await get("post=atlantis")).status).toBe(404);
  });

  it("answers the post's name and its updates by kind of case, oldest first", async () => {
    getPostDetail.mockResolvedValue({
      key: "mumbai",
      slug: "mumbai",
      name: "Mumbai",
      history: [
        { asOf: "2026-09-01", cells: cells("2025-01") },
        { asOf: "2026-10-01", cells: cells("2025-02") },
      ],
      months: [],
    });
    const res = await get("post=mumbai");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ ok: true, name: "Mumbai" });
    expect(body.readings.employment).toEqual([
      { asOf: "2026-09-01", month: "2025-01" },
      { asOf: "2026-10-01", month: "2025-02" },
    ]);
    expect(body.readings.family).toEqual([
      { asOf: "2026-09-01", month: null },
      { asOf: "2026-10-01", month: null },
    ]);
    expect(body).toHaveProperty("pausedSince");
    // The post's visa counts stay on its page: the case page needs the scheduling alone.
    expect(body).not.toHaveProperty("months");
  });

  it("says a failed read is one, never an empty history", async () => {
    getPostDetail.mockRejectedValue(new Error("down"));
    const res = await get("post=mumbai");
    expect(res.status).toBe(503);
    expect((await res.json()).ok).toBe(false);
  });

  it("exports its handler and its rendering setting only", () => {
    expect(Object.keys(route).sort()).toEqual(["GET", "dynamic"]);
  });
});
