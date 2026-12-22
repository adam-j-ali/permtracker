import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The finder's route: it cuts and checks what was typed before anything reads, hands the ask to the one function
 * every surface shares, and turns that function's three endings into three statuses: an answer (200), a refusal
 * with its sentence (400), a failed read (503, never an empty list).
 */
const findCase = vi.fn();
vi.mock("@/lib/findCase", () => ({ findCase: (...a: unknown[]) => findCase(...a) }));
vi.mock("@convex/lib/time", async (importOriginal) => ({ ...(await importOriginal<object>()), easternDay: () => "2026-11-10" }));
const seriesOf = vi.fn();
vi.mock("@/lib/search/engine", () => ({ seriesOf: (...a: unknown[]) => seriesOf(...a) }));
vi.mock("@/lib/db/client", () => ({ rows: vi.fn() }));
vi.mock("@/lib/db/searchStatusSince", () => ({ withStatusSince: async <T,>(_p: string, list: T[]) => list, sweepDayOf: async () => null }));
let searchIsOn = true;
vi.mock("@/lib/search/switch", () => ({ searchOn: () => searchIsOn }));

const { GET } = await import("../route");

const get = (query: string) => GET(new Request(`https://permtracker.app/api/find-case?${query}`));
const answer = { program: "perm", asked: { employer: "", title: "", firm: "" }, by: "window", window: { from: "2026-01-05", to: "2026-01-05", assumed: false }, cases: [], matched: 0, ofEmployer: null, capped: false, period: null, close: [], firm: null, firmUnknown: false, decidedOnly: false };

beforeEach(() => {
  findCase.mockReset();
  findCase.mockResolvedValue({ ok: true, answer });
});

describe("GET /api/find-case", () => {
  it("hands the ask on, trimmed, with PERM as the program when none is named", async () => {
    const res = await get("employer=%20Acme%20&title=engineer&firm=smith&from=2026-01-05&to=2026-01-31");
    expect(res.status).toBe(200);
    expect(findCase).toHaveBeenCalledWith("perm", { employer: "Acme", title: "engineer", firm: "smith", from: "2026-01-05", to: "2026-01-31" }, "2026-11-10");
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=900");
  });

  it("leaves empty fields out of the answer", async () => {
    const body = await (await get("program=lca&from=2026-01-05")).json();
    expect(findCase.mock.calls[0]![0]).toBe("lca");
    expect(body).toMatchObject({ by: "window", matched: 0, capped: false });
    expect("period" in body).toBe(false);
    expect("firm" in body).toBe(false);
  });

  it("hands on each seasonal program alone and the filters beside the boxes, only those given", async () => {
    await get("program=h2b&state=tx&city=Austin&dfrom=2026-01-01&dto=2026-02-01&wmin=30000&wmax=90000&sort=wage-desc");
    expect(findCase).toHaveBeenCalledWith(
      "h2b",
      { employer: "", title: "", firm: "", from: "", to: "", state: "tx", city: "Austin", decidedFrom: "2026-01-01", decidedTo: "2026-02-01", wageMin: 30000, wageMax: 90000, sort: "wage-desc" },
      "2026-11-10",
    );
    findCase.mockClear();
    await get("program=cw1&employer=acme&wmin=lots");
    expect(Number.isNaN((findCase.mock.calls[0]![1] as { wageMin: number }).wageMin)).toBe(true);
    expect("state" in (findCase.mock.calls[0]![1] as object)).toBe(false);
  });

  it("refuses an unknown program and an over-long box before any read", async () => {
    expect((await get("program=h1b&employer=acme")).status).toBe(400);
    expect((await get(`employer=${"a".repeat(121)}`)).status).toBe(400);
    expect((await get(`title=${"a".repeat(81)}`)).status).toBe(400);
    expect((await get(`firm=${"a".repeat(121)}`)).status).toBe(400);
    expect(findCase).not.toHaveBeenCalled();
  });

  it("answers a refusal with its own sentence and the reason", async () => {
    findCase.mockResolvedValue({ ok: false, why: "too-long", message: "Pick dates three months apart or less, or add the employer's name or the law firm." });
    const res = await get("title=engineer&from=2026-01-01&to=2026-08-01");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Pick dates three months apart or less, or add the employer's name or the law firm.", why: "too-long" });
  });

  it("answers a failed read with 503, never an empty list, and isn't kept", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    findCase.mockRejectedValue(new Error("database is locked"));
    const res = await get("employer=acme&from=2026-01-05");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect((await res.json()).error).toMatch(/couldn't be read/);
    err.mockRestore();
  });
});

/**
 * view=nearby: the days either side of a missed day that a name was filed on, for the finder in every case box. The
 * finder's route answers it, not the search's: the search sits behind Cloudflare's browser check, and the case box
 * runs in frames on other sites, where that check can't be passed.
 */
describe("GET /api/find-case?view=nearby", () => {
  const point = (day: string, total: number) => ({ period: { grain: "day", start: day, end: day }, total });
  beforeEach(() => {
    seriesOf.mockReset();
    searchIsOn = true;
  });

  it("counts the name's filings a week either side of the day, by filing day, through the one search", async () => {
    seriesOf.mockResolvedValue([point("2026-01-28", 2), point("2026-01-29", 0), point("2026-02-02", 1)]);
    const res = await get("view=nearby&program=seasonal&employer=%20Zenith%20&day=2026-01-30");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ days: [{ day: "2026-01-28", n: 2 }, { day: "2026-02-02", n: 1 }] });
    const [query, grain, lens] = seriesOf.mock.calls[0]!;
    expect(query).toMatchObject({ text: "Zenith", programs: ["h2a", "h2b", "cw1"], filedFrom: "2026-01-23", filedTo: "2026-02-06" });
    expect([grain, lens]).toEqual(["day", "filed"]);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=900");
    expect(findCase).not.toHaveBeenCalled();
  });

  it("refuses an ask without a name or a day before any read", async () => {
    expect((await get("view=nearby&day=2026-01-30")).status).toBe(400);
    expect((await get("view=nearby&employer=zenith&day=2026-1-30")).status).toBe(400);
    expect((await get(`view=nearby&employer=${"a".repeat(121)}&day=2026-01-30`)).status).toBe(400);
    expect(seriesOf).not.toHaveBeenCalled();
  });

  it("answers 503 when the search is off or its read fails, never an empty list", async () => {
    searchIsOn = false;
    expect((await get("view=nearby&employer=zenith&day=2026-01-30")).status).toBe(503);
    searchIsOn = true;
    seriesOf.mockRejectedValue(new Error("busy"));
    const res = await get("view=nearby&employer=zenith&day=2026-01-30");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});
