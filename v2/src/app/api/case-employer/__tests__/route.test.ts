import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/case-employer?case=<id>: the employer's record for a signed-in person's own H-1B or H-2 case. The case
 * comes from Convex with the person's own session, never the employer's name from the request; the name maps to a page
 * only on an exact match; a failed read is said, never answered as "no record".
 */

const token = vi.fn();
const fetchQuery = vi.fn();
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: () => token() }));
vi.mock("convex/nextjs", () => ({ fetchQuery: (...a: unknown[]) => fetchQuery(...a) }));

const lookupEmployer = vi.fn();
vi.mock("@/lib/api/employerLookup", () => ({ MIN_DECIDED_FOR_SHARE: 30, lookupEmployer: (n: string) => lookupEmployer(n) }));
const lcaYears = vi.fn();
vi.mock("@/lib/db/lcaYears", () => ({ lcaYears: (s: string) => lcaYears(s) }));
const employerMatch = vi.fn();
vi.mock("@/lib/db/employerSlugs", () => ({ employerMatch: (s: string) => employerMatch(s) }));
const seasonalLine = vi.fn();
vi.mock("@/lib/db/employerPrograms", () => ({ seasonalLine: (m: unknown) => seasonalLine(m) }));
const jobOrderMatch = vi.fn();
vi.mock("@/lib/db/seasonalCases", () => ({ jobOrderMatch: (n: string) => jobOrderMatch(n) }));

const lcaWagePlace = vi.fn();
vi.mock("@/lib/db/lcaWageSpread", () => ({ lcaWagePlace: (n: string) => lcaWagePlace(n) }));

const { GET } = await import("../route");

const req = (q = "?case=c1") => new Request(`http://localhost/api/case-employer${q}`);
const H1B = { _id: "c1", caseType: "h1b", employerName: "Acme Robotics" };
const exact = (slug = "acme-robotics") => ({
  ok: true,
  data: { query: "Acme Robotics", shareFloor: 30, match: "exact", employer: { name: "ACME ROBOTICS INC", slug } },
});

describe("GET /api/case-employer", () => {
  beforeEach(() => {
    token.mockReset().mockResolvedValue("session-token");
    fetchQuery.mockReset().mockResolvedValue(H1B);
    lookupEmployer.mockReset().mockResolvedValue(exact());
    lcaYears.mockReset().mockResolvedValue([
      { fy: 2025, certified: 40, denied: 0, withdrawn: 1 },
      { fy: 2026, certified: 5, denied: 1, withdrawn: 0 },
    ]);
    employerMatch.mockReset().mockResolvedValue({ where: "employer_slug IN (?)", args: ["acme-robotics"], basis: "map", spellings: 1 });
    seasonalLine.mockReset().mockResolvedValue({ program: "seasonal", published: 12, pending: 2, medianAnnualWage: null, wageN: 12, medianHourlyWage: 18.5, workersCertified: 340 });
  });

  it("answers an H-1B case with the employer's LCAs by year, read under the case's own employer name", async () => {
    const res = await GET(req());
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=600");
    expect(fetchQuery.mock.calls[0]![1]).toEqual({ id: "c1" });
    expect(fetchQuery.mock.calls[0]![2]).toEqual({ token: "session-token" });
    expect(lookupEmployer).toHaveBeenCalledWith("Acme Robotics");
    const body = await res.json();
    // 45 certified, 1 denied: 45 / 46 decided, so 0.978; 46 decisions clears the floor of 30.
    expect(body).toMatchObject({ ok: true, employer: { name: "ACME ROBOTICS INC", slug: "acme-robotics", lca: { certified: 45, denied: 1, withdrawn: 1, certifiedShare: 0.978 } } });
    expect(body.employer.seasonal).toBeUndefined();
  });

  it("gives an H-2A case its matched job order even with no employer page, and leaves the line out when the read fails", async () => {
    fetchQuery.mockResolvedValue({ ...H1B, caseType: "h2a", h2CaseNumber: "H-300-26290-300100" });
    lookupEmployer.mockResolvedValue({ ok: true, data: { query: "Acme Robotics", shareFloor: 30, match: "none", employer: null } });
    const match = { jobOrder: "JO-A-300-26271-264525", application: "H-300-26290-300100" };
    jobOrderMatch.mockResolvedValueOnce(match).mockRejectedValueOnce(new Error("timeout"));
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null, match });
    expect(jobOrderMatch).toHaveBeenCalledWith("H-300-26290-300100");
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
  });

  it("places an H-1B case's own LCA wage with no employer page too, and leaves it out when the read fails", async () => {
    fetchQuery.mockResolvedValue({ ...H1B, lcaCaseNumber: "I-200-26212-123456" });
    lookupEmployer.mockResolvedValue({ ok: true, data: { query: "Acme Robotics", shareFloor: 30, match: "none", employer: null } });
    const wages = { soc: "15-1252", title: "Software Developers", state: "CA", offered: 150_000, placed: { percentile: 50, n: 500, p25: 1, p50: 2, p75: 3 } };
    lcaWagePlace.mockResolvedValueOnce(wages).mockRejectedValueOnce(new Error("timeout"));
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null, wages });
    expect(lcaWagePlace).toHaveBeenCalledWith("I-200-26212-123456");
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
  });

  it("answers an H-2 case with the employer's seasonal line", async () => {
    fetchQuery.mockResolvedValue({ ...H1B, caseType: "h2b" });
    const body = await (await GET(req())).json();
    expect(body.employer.seasonal).toEqual({ applications: 12, pending: 2, workersCertified: 340, medianHourlyWage: 18.5 });
    expect(body.employer.lca).toBeUndefined();
    expect(lcaYears).not.toHaveBeenCalled();
    // The employer page's floor: no median hourly wage from fewer than 10 wages.
    seasonalLine.mockResolvedValue({ program: "seasonal", published: 4, pending: null, medianAnnualWage: null, wageN: 4, medianHourlyWage: 16, workersCertified: 20 });
    expect((await (await GET(req())).json()).employer.seasonal).toEqual({ applications: 4, pending: null, workersCertified: 20, medianHourlyWage: null });
  });

  it("says nothing for a near match, a name with no page, a green card case or a case with no employer", async () => {
    lookupEmployer.mockResolvedValue({ ...exact(), data: { ...exact().data, match: "possible" } });
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
    lookupEmployer.mockResolvedValue({ ok: true, data: { query: "Acme Robotics", shareFloor: 30, match: "none", employer: null } });
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
    fetchQuery.mockResolvedValue({ ...H1B, caseType: undefined });
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
    fetchQuery.mockResolvedValue({ ...H1B, employerName: "  " });
    expect(await (await GET(req())).json()).toEqual({ ok: true, employer: null });
    expect(lcaYears).not.toHaveBeenCalled();
  });

  it("refuses a signed-out reader, a missing case id and someone else's case", async () => {
    token.mockResolvedValue(undefined);
    expect((await GET(req())).status).toBe(401);
    token.mockResolvedValue("session-token");
    expect((await GET(req(""))).status).toBe(400);
    fetchQuery.mockResolvedValue(null);
    expect((await GET(req())).status).toBe(404);
    expect(lookupEmployer).not.toHaveBeenCalled();
  });

  it("says a failed read failed, never no record", async () => {
    lcaYears.mockRejectedValue(new Error("sqld down"));
    const res = await GET(req());
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, message: "The employer's records couldn't be read just now." });
    lcaYears.mockResolvedValue([]);
    lookupEmployer.mockResolvedValue({ ok: false, status: 500, code: "internal_error", message: "x" });
    expect((await GET(req())).status).toBe(503);
  });
});
