import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/step-estimates: the three kinds of figure for the I-485 and the work permit, for the case page's green card
 * tab. It takes no case data but, optionally, the case's field office code. A source that fails is named in `unreadable` and the rest still answer; all three failed
 * is a 503 that says so.
 */

const getUscisPosted = vi.fn();
const getSampleMonths = vi.fn();
const getReportedSummary = vi.fn();
const getOfficeSummary = vi.fn();
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths }));
vi.mock("@/lib/db/reportedSummary", () => ({ getReportedSummary, getOfficeSummary }));

const ask = (query = "") => new Request(`https://permtracker.app/api/step-estimates${query}`);

const { GET } = await import("../route");

const SUMMARY = {
  steps: [
    { id: "i485-gc", label: "", group: "i485", verified: false, n: 37, windowDays: 365, median: 410, p25: 360, p75: 470, before: null, allTime: 37, months: [] },
  ],
};

describe("GET /api/step-estimates", () => {
  beforeEach(() => {
    getUscisPosted.mockReset().mockResolvedValue(null);
    getSampleMonths.mockReset().mockResolvedValue(null);
    getReportedSummary.mockReset().mockResolvedValue(SUMMARY);
    getOfficeSummary.mockReset().mockResolvedValue({
      today: "2026-12-13",
      cases: 40,
      steps: [{ ...SUMMARY.steps[0], n: 13, median: 113, p25: 90, p75: 150 }],
    });
  });

  it("brings a known field office's own figures when the page names it, and reads no office for an unknown code", async () => {
    const body = await (await GET(ask("?office=phi"))).json();
    expect(getOfficeSummary).toHaveBeenCalledWith("PHI");
    expect(body.office).toMatchObject({ code: "PHI", i485: { n: 13, median: 113, p25: 90, p75: 150 }, interview: null });
    getOfficeSummary.mockClear();
    const none = await (await GET(ask("?office=ZZZ"))).json();
    expect(getOfficeSummary).not.toHaveBeenCalled();
    expect(none.office).toBeUndefined();
  });

  it("answers both steps, cached for a while, from the readers the public pages use", async () => {
    const res = await GET(ask());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toMatch(/max-age/);
    const body = await res.json();
    expect(body.steps.i485.community).toMatchObject({ median: 410, n: 37 });
    expect(body.steps.ead).toEqual({ official: null, measured: null, community: null });
    expect(body.unreadable).toEqual([]);
  });

  it("names a source it couldn't read and still answers the rest", async () => {
    getSampleMonths.mockRejectedValue(new Error("db down"));
    const body = await (await GET(ask())).json();
    expect(body.unreadable).toEqual(["sample"]);
    expect(body.steps.i485.community).not.toBeNull();
  });

  it("is a 503 when nothing could be read", async () => {
    getUscisPosted.mockRejectedValue(new Error("db down"));
    getSampleMonths.mockRejectedValue(new Error("db down"));
    getReportedSummary.mockRejectedValue(new Error("db down"));
    const res = await GET(ask());
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
