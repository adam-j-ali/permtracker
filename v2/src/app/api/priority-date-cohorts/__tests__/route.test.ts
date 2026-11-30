import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getPriorityDateView = vi.fn();
vi.mock("@/lib/db/reportedSummary", () => ({ getPriorityDateView }));
const { GET } = await import("../route");

const step = (id: string, n: number) => ({ id, n, median: n >= 5 ? 98 : null, p25: null, p75: null, medianMonth: null });
const VIEW = {
  today: "2026-11-29",
  floor: 5,
  steps: [{ id: "filed", label: "I-485 filed" }],
  cohorts: [
    { category: "EB-2", country: "India", month: "2024-11", people: 6, steps: [step("filed", 6), step("ead", 5)], newest: [] },
    { category: "EB-2", country: "India", month: "2024-12", people: 1, steps: [step("filed", 1)], newest: [] },
  ],
};
const get = (search = "") => GET(new NextRequest(`https://permtracker.app/api/priority-date-cohorts${search}`));

describe("GET /api/priority-date-cohorts", () => {
  // In braces: a hook that returns a function has it called as its teardown, and mockReset returns the mock.
  beforeEach(() => {
    getPriorityDateView.mockReset();
  });

  it("with no pick, sends the pickers' lists and no one's figures, cached ten minutes", async () => {
    getPriorityDateView.mockResolvedValue(VIEW);
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.index.lines).toEqual([{ category: "EB-2", country: "India", months: ["2024-12", "2024-11"] }]);
    expect(JSON.stringify(body)).not.toContain('"people"');
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=600");
  });

  it("with a pick, sends that one line", async () => {
    getPriorityDateView.mockResolvedValue(VIEW);
    const body = await (await get("?category=EB-2&country=India&month=2024-11")).json();
    expect(body.cohort.people).toBe(6);
    expect(body.floor).toBe(5);
    const none = await (await get("?category=EB-2&country=India&month=2019-01")).json();
    expect(none.ok).toBe(true);
    expect(none.cohort).toBeNull();
  });

  it("refuses a half pick as a bad request, never a rate limit", async () => {
    getPriorityDateView.mockResolvedValue(VIEW);
    const res = await get("?category=EB-2");
    expect(res.status).toBe(400);
  });

  it("says the figures aren't built yet, uncached", async () => {
    getPriorityDateView.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });

  it("names a failed read, uncached", async () => {
    getPriorityDateView.mockImplementation(async () => {
      throw new Error("db down");
    });
    const res = await get();
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
