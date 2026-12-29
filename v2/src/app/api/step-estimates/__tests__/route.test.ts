import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/step-estimates: the three kinds of figure for the I-485 and the work permit, for the case page's green card
 * tab. It takes no case data but, optionally, the case's field office code. A source that fails is named in `unreadable` and the rest still answer; all three failed
 * is a 503 that says so.
 */

const getUscisPosted = vi.fn();
const getSampleMonths = vi.fn();
const getPremiumSpeed = vi.fn();
const getReportedSummary = vi.fn();
const getOfficeSummary = vi.fn();
const getFamilySummary = vi.fn();
const getOfficeFamilySummary = vi.fn();
const getAsylumFigures = vi.fn();
vi.mock("@/lib/db/uscisPosted", () => ({ getUscisPosted }));
vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths, getPremiumSpeed }));
vi.mock("@/lib/db/reportedSummary", () => ({ getReportedSummary, getOfficeSummary, getFamilySummary, getOfficeFamilySummary, getAsylumFigures }));
const getN400OfficeQuarters = vi.fn();
const getUscisFormQuarter = vi.fn();
vi.mock("@/lib/db/uscisQuarterly", () => ({ getN400OfficeQuarters, getUscisFormQuarter }));
const getN400Counts = vi.fn();
vi.mock("@/lib/db/n400Offices", () => ({ getN400Counts }));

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
    getPremiumSpeed.mockReset().mockResolvedValue(null);
    getReportedSummary.mockReset().mockResolvedValue(SUMMARY);
    getFamilySummary.mockReset().mockResolvedValue({ steps: [{ ...SUMMARY.steps[0], n: 21, median: 300, p25: 250, p75: 340 }] });
    getOfficeFamilySummary.mockReset().mockResolvedValue({ today: "2026-12-13", cases: 9, steps: [{ ...SUMMARY.steps[0], n: 9, median: 200, p25: 150, p75: 260 }] });
    getOfficeSummary.mockReset().mockResolvedValue({
      today: "2026-12-13",
      cases: 40,
      steps: [{ ...SUMMARY.steps[0], n: 13, median: 113, p25: 90, p75: 150 }],
    });
    const n400Row = (quarter: number, pending: number) => ({ fy: 2026, quarter, quarterEnd: "", sourceFile: "", received: 3710, approved: 1059, denied: 258, pending });
    getN400OfficeQuarters.mockReset().mockResolvedValue({ newest: { fy: 2026, quarter: 3 }, rows: [n400Row(2, 14776), n400Row(3, 17300)] });
    getN400Counts.mockReset().mockResolvedValue(null);
    getUscisFormQuarter.mockReset().mockResolvedValue({ fy: 2026, quarter: 3, forms: [{ form: "I-821D", title: "Consideration of Deferred Action for Childhood Arrivals", medianMonths: 4.1 }] });
  });

  it("hands over the asylum totals alone, and says so when they can't be read", async () => {
    const figures = { builtOn: "2027-01-04", all: [], offices: [], outcomes: null };
    getAsylumFigures.mockResolvedValueOnce(figures);
    const res = await GET(ask("?view=asylum"));
    expect(await res.json()).toEqual({ ok: true, figures });
    // A figure taken down can't live on in a copy for an hour.
    expect(res.headers.get("Cache-Control")).toBe("public, max-age=600");
    expect(getUscisPosted).not.toHaveBeenCalled();
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    getAsylumFigures.mockRejectedValueOnce(new Error("down"));
    expect((await GET(ask("?view=asylum"))).status).toBe(503);
  });

  it("hands over one field office's N-400 counts alone, and nothing for another code or a failed read", async () => {
    const counts = { country: { first: "2024-10", months: [] }, ends: ["2026-09-30"], offices: { ATL: [[1, 2, 3]], BOS: [[4, 5, 6]] } };
    getN400Counts.mockResolvedValue(counts);
    expect(await (await GET(ask("?view=n400&office=atl"))).json()).toEqual({ ok: true, n400Line: { office: "ATL", name: "Atlanta", counts: { ...counts, offices: { ATL: [[1, 2, 3]] } } } });
    expect(getUscisPosted).not.toHaveBeenCalled();
    for (const code of ["NSC", "ZZZ", ""]) expect((await GET(ask(`?view=n400&office=${code}`))).status, code).toBe(404);
    vi.spyOn(console, "error").mockImplementation(() => {});
    getN400Counts.mockRejectedValueOnce(new Error("down"));
    expect((await GET(ask("?view=n400&office=ATL"))).status).toBe(503);
    vi.restoreAllMocks();
  });

  it("reads USCIS's quarterly counts only for the road whose step shows them", async () => {
    const n400 = await (await GET(ask("?basis=n400&office=atl"))).json();
    expect(getN400OfficeQuarters).toHaveBeenCalledWith("ATL");
    expect(n400.n400Quarter).toMatchObject({ office: "ATL", now: { quarter: 3, pending: 17300 }, before: { quarter: 2, pending: 14776 } });
    expect(n400.n400Quarter.now).not.toHaveProperty("sourceFile");
    const daca = await (await GET(ask("?basis=daca"))).json();
    expect(daca.dacaQuarter).toEqual({ fy: 2026, quarter: 3, medianMonths: 4.1 });
    getUscisFormQuarter.mockResolvedValue({
      fy: 2026,
      quarter: 4,
      forms: [
        { form: "I-130", title: "Petition for Alien Relative (Immediate Relative)", medianMonths: 9 },
        { form: "I-130", title: "Petition for Alien Relative (All Other Relative)", medianMonths: 28.5 },
      ],
    });
    const family = await (await GET(ask("?basis=family"))).json();
    expect(family.i130Quarter).toEqual({ fy: 2026, quarter: 4, immediate: 9, other: 28.5 });
    expect(family).not.toHaveProperty("dacaQuarter");
    getN400OfficeQuarters.mockClear();
    getUscisFormQuarter.mockClear();
    const employment = await (await GET(ask("?basis=employment&office=atl"))).json();
    expect(getN400OfficeQuarters).not.toHaveBeenCalled();
    expect(getUscisFormQuarter).not.toHaveBeenCalled();
    expect(employment).not.toHaveProperty("n400Quarter");
  });

  it("sends the usual premium I-140 days, and answers without them when that read fails", async () => {
    getPremiumSpeed.mockResolvedValue({ as_of: "2026-12-20", through: "2026-12-20", cap: 16, min_week: 1, dated: [0, 4], undated: 0, rule: [0, 0, 0], weeks: [["2026-12-14", [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 2, 0, 1, 0, 0, 0]]] });
    expect((await (await GET(ask())).json()).premiumI140).toEqual([9, 11]);
    getPremiumSpeed.mockRejectedValue(new Error("down"));
    const res = await GET(ask());
    expect([res.status, (await res.json()).premiumI140]).toEqual([200, null]);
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

  it("dates a family case from family reports and an asylum case from no one's, never from employment reports", async () => {
    const family = await (await GET(ask("?basis=family&office=phi"))).json();
    expect(family.steps.i485.community).toMatchObject({ median: 300, n: 21 });
    expect(getOfficeFamilySummary).toHaveBeenCalledWith("PHI");
    expect(getOfficeSummary).not.toHaveBeenCalled();
    expect(family.office).toMatchObject({ code: "PHI", i485: { n: 9, median: 200 } });
    const asylum = await (await GET(ask("?basis=asylum"))).json();
    expect(asylum.steps.i485.community).toBeNull();
    const employment = await (await GET(ask("?basis=employment"))).json();
    expect(employment.steps.i485.community).toMatchObject({ median: 410, n: 37 });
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
