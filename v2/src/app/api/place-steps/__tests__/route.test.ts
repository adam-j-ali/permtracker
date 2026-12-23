import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const getStepPlaces = vi.fn();
const getPlaceTimes = vi.fn();
vi.mock("@/lib/db/reportedSummary", () => ({ getStepPlaces, getPlaceTimes, PLACE: /^(office|center):[A-Z]{3}$/ }));

const { GET } = await import("../route");
const ask = (q: string) => GET(new Request(`https://permtracker.app/api/place-steps?${q}`));

const row = (kind: string, code: string, n: number, median: number | null) => ({ kind, code, n, median, p90: median, windowDays: median === null ? null : 183 });
const STORED = {
  today: "2026-12-23",
  employment: [
    { id: "i485-gc", label: "I-485 filed to green card", places: [row("office", "SFR", 47, 202), row("office", "NBC", 21, 172)] },
    { id: "nvc-interview", label: "NVC to interview", places: [row("post", "montreal", 9, 80)] },
  ],
  family: [{ id: "i485-gc", label: "I-485 filed to green card", places: [row("office", "SFR", 3, null)] }],
};

describe("GET /api/place-steps with no time frame", () => {
  beforeEach(() => {
    getStepPlaces.mockReset().mockResolvedValue(STORED);
    getPlaceTimes.mockReset();
  });

  it("answers one place's stored figures, family-based apart from employment-based", async () => {
    const employment = await (await ask("place=office:SFR&basis=employment")).json();
    expect(employment).toEqual({ today: "2026-12-23", steps: [{ id: "i485-gc", label: "I-485 filed to green card", n: 47, median: 202, p90: 202, windowDays: 183 }] });
    const family = await (await ask("place=office:SFR&basis=family")).json();
    expect(family.steps).toMatchObject([{ n: 3, median: null }]);
    expect(getPlaceTimes).not.toHaveBeenCalled();
  });

  it("reads a consulate's one list for either basis, and an empty list where nobody reported", async () => {
    expect((await (await ask("place=post:montreal&basis=family")).json()).steps).toMatchObject([{ id: "nvc-interview", n: 9 }]);
    const none = await ask("place=office:BOI&basis=employment");
    expect(none.status).toBe(200);
    expect((await none.json()).steps).toEqual([]);
  });

  it("refuses a malformed place or basis, and never calls a failed read an empty place", async () => {
    expect((await ask("place=office:sfr&basis=employment")).status).toBe(400);
    expect((await ask("place=office:SFR&basis=asylum")).status).toBe(400);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    getStepPlaces.mockResolvedValue(null);
    expect((await ask("place=office:SFR&basis=employment")).status).toBe(503);
    quiet.mockRestore();
  });

  it("still counts a picked time frame from the place's cases", async () => {
    getPlaceTimes.mockResolvedValue({ "i485-gc": { n: 5, median: 100, p90: null } });
    expect(await (await ask("place=office:SFR&time=3")).json()).toEqual({ "i485-gc": { n: 5, median: 100, p90: null } });
    expect(getStepPlaces).not.toHaveBeenCalled();
  });
});
