import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * One consulate's interview scheduling, State's updates of it by kind of case, for the case page's own interview
 * estimate: a checked post, a named miss, and a failed read said as one. Aggregates only: it takes no case data.
 */

const getPostDetail = vi.fn();
vi.mock("@/lib/db/consularPosts", () => ({ getPostDetail }));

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
