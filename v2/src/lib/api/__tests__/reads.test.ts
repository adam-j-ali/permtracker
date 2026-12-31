import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The entity answers carry two dates: the last decision in DOL's published
// files (meta.asOf) and the sweep that read DOL's live status (pendingNow.asOf).
// Both were null before Oct 3 2026, so an assistant quoting the counts had no
// date to give.
const getEntityBySlug = vi.fn();
const getFreshness = vi.fn();
const entityPending = vi.fn();
const searchByName = vi.fn();

vi.mock("@/lib/db/publicData", () => ({
  getEntityBySlug: (...a: unknown[]) => getEntityBySlug(...a),
  getFreshness: (...a: unknown[]) => getFreshness(...a),
  getLiveBacklog: vi.fn(),
}));
vi.mock("@/lib/db/entityDetail", () => ({ entityPending: (...a: unknown[]) => entityPending(...a) }));
const getEmployerMonths = vi.fn();
vi.mock("@/lib/db/employerWait", () => ({ getEmployerMonths: (...a: unknown[]) => getEmployerMonths(...a) }));
vi.mock("@/lib/db/entities", () => ({ searchByName: (...a: unknown[]) => searchByName(...a) }));
const lookupCase = vi.fn();
vi.mock("@/lib/db/caseLookup", () => ({ lookupCase: (...a: unknown[]) => lookupCase(...a) }));
vi.mock("@/lib/db/client", () => ({ one: vi.fn() }));
vi.mock("@/lib/db/processingTimes", () => ({ getProcessingTimes: vi.fn() }));
vi.mock("@/lib/db/permLine", () => ({ getPermLine: vi.fn() }));
vi.mock("@/lib/db/pulse", () => ({ getObservedDays: vi.fn() }));
const pwdLookup = vi.fn();
const pwdDisclosed = vi.fn();
vi.mock("@/lib/db/pwdCases", () => ({ pwd: { lookup: (...a: unknown[]) => pwdLookup(...a), lookupDisclosed: (...a: unknown[]) => pwdDisclosed(...a) } }));
const pwdEst = vi.fn();
const pwdDay = vi.fn();
vi.mock("@/lib/db/estimate", () => ({ getPwdEstimatorData: () => pwdEst() }));
const pwdLine = vi.fn(async (): Promise<unknown> => null);
const permWaits = vi.fn(async (): Promise<unknown> => null);
vi.mock("@/lib/db/pwdDayQueue", () => ({ getPwdDayData: () => pwdDay(), getPwdLine: () => pwdLine(), getPermWaitTrend: () => permWaits() }));
vi.mock("@/lib/db/lcaCases", () => ({ lca: {} }));
const seasonalLookup = vi.fn();
const seasonalDisclosed = vi.fn();
const seasonalRecord = vi.fn();
const seasonalPosting = vi.fn();
vi.mock("@/lib/db/seasonalCases", () => ({
  seasonal: {
    lookup: (...a: unknown[]) => seasonalLookup(...a),
    lookupDisclosed: (...a: unknown[]) => seasonalDisclosed(...a),
  },
  lookupSeasonalRecord: (...a: unknown[]) => seasonalRecord(...a),
  lookupSeasonalPosting: (...a: unknown[]) => seasonalPosting(...a),
}));
const estimatePermCase = vi.fn();
vi.mock("@/lib/db/permEstimate", () => ({
  estimatePermCase: (...a: unknown[]) => estimatePermCase(...a),
  loadPermEstimateContext: vi.fn(async () => ({})),
}));

const findCase = vi.fn();
vi.mock("@/lib/findCase", () => ({ findCase: (...a: unknown[]) => findCase(...a) }));

const timing = vi.fn();
const check = vi.fn();
vi.mock("@/lib/db/seasonalTiming", () => ({ getSeasonalTiming: () => timing(), getSeasonalCheck: () => check() }));
const waiting = vi.fn(async (): Promise<unknown> => [
  { code: "C-500", month: "2026-09", pending: 14 },
  { code: "P-400", month: "2026-09", pending: 12 },
]);
vi.mock("@/lib/db/seasonalBoard", () => ({ getSeasonalWaiting: () => waiting() }));

import { getLiveBacklog } from "@/lib/db/publicData";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { getPermLine } from "@/lib/db/permLine";
import { getObservedDays } from "@/lib/db/pulse";
import { findCases, readCase, readEntity, readEstimate, readQueue, searchEntities } from "../reads";

const adobe = {
  slug: "adobe-inc",
  name: "Adobe Inc.",
  rank: 40,
  total: 1200,
  certified: 1100,
  denied: 20,
  medianDays: 480,
  medianAnnualWage: 180000,
  state: "CA",
  code: null,
  recent12m: 300,
};

beforeEach(() => {
  getEntityBySlug.mockReset().mockResolvedValue(adobe);
  getFreshness.mockReset().mockResolvedValue({
    "perm-cases": { asOf: "2026-06-30T00:00:00Z" },
    "perm-case-status": { asOf: "2026-10-02T09:14:00Z" },
  });
  entityPending.mockReset().mockResolvedValue({
    tracked: 230,
    pending: 224,
    stages: [
      { status: "APPLICATION ON HOLD", n: 216 },
      { status: "ANALYST REVIEW", n: 8 },
    ],
    oldest: "2025-02-11T00:00:00Z",
  });
  searchByName.mockReset().mockResolvedValue([adobe]);
});

describe("an employer over a time", () => {
  const held = {
    from: "2026-09",
    to: "2026-11",
    months: { filed: { "2026-09": 4, "2026-11": 2 }, waits: { "2026-11": { "400": 3 } }, moves: { "2026-11": [3, 1, 0, 0] }, recent: {} },
  };

  it("adds the months asked, naming them, with null where nothing is held", async () => {
    getEmployerMonths.mockReset().mockResolvedValue(held);
    const r = await readEntity("employer", "adobe-inc", "2026-11");
    if (!r.ok) throw new Error(r.message);
    expect(r.data.period).toMatchObject({ time: "2026-11", months: { from: "2026-11", to: "2026-11" }, wholeMonths: true, filed: 2, certified: 3, denied: 1, decidedForMedian: 3 });
    const none = await readEntity("employer", "adobe-inc", "2026-10");
    expect(none.ok && none.data.period).toMatchObject({ filed: null, certified: null, denied: null, medianDays: null });
  });

  it("refuses a time it can't count, and answers as before without one", async () => {
    getEmployerMonths.mockReset().mockResolvedValue(held);
    expect(await readEntity("employer", "adobe-inc", "2019-01")).toMatchObject({ ok: false, status: 400 });
    expect(await readEntity("employer", "adobe-inc", "soon")).toMatchObject({ ok: false, status: 400 });
    getEmployerMonths.mockClear();
    const plain = await readEntity("employer", "adobe-inc");
    expect(plain.ok && "period" in plain.data).toBe(false);
    expect(getEmployerMonths).not.toHaveBeenCalled();
  });

  it("says the months aren't loaded before the table is filled", async () => {
    getEmployerMonths.mockReset().mockResolvedValue(null);
    expect(await readEntity("employer", "adobe-inc", "3")).toMatchObject({ ok: false, status: 503 });
  });
});

describe("readEntity", () => {
  it("dates the published counts and the live pending count separately", async () => {
    const r = await readEntity("employer", "adobe-inc");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.meta.asOf).toBe("2026-06-30");
    expect(r.data.pendingNow).toEqual({
      pending: 224,
      casesTracked: 230,
      byStatus: [
        { status: "APPLICATION ON HOLD", cases: 216 },
        { status: "ANALYST REVIEW", cases: 8 },
      ],
      oldestPendingFiled: "2025-02-11",
      asOf: "2026-10-02",
    });
  });

  it("answers without the pending block when the live read fails", async () => {
    entityPending.mockRejectedValue(new Error("db down"));
    const r = await readEntity("employer", "adobe-inc");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.pendingNow).toBeNull();
  });

  it("answers with null dates when the freshness read fails", async () => {
    getFreshness.mockRejectedValue(new Error("db down"));
    const r = await readEntity("employer", "adobe-inc");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.meta.asOf).toBeNull();
    expect((r.data.pendingNow as { asOf: string | null }).asOf).toBeNull();
  });

  it("still 404s a name with no page", async () => {
    getEntityBySlug.mockResolvedValue(null);
    const r = await readEntity("employer", "nobody-here");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(404);
  });
});

describe("searchEntities", () => {
  it("dates the results by the published files", async () => {
    const r = await searchEntities("employer", "adobe");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.meta.asOf).toBe("2026-06-30");
  });
});

describe("fields by kind", () => {
  it("gives an employer its offered wage with its unit, years and date, no state or occupation code", async () => {
    const r = await readEntity("employer", "adobe-inc");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.medianAnnualWage).toBe(180000);
    expect(r.data.medianOfferedWage).toMatch(/\$180,000 a year.*since FY2024.*through 2026-06-30/);
    expect(r.data).not.toHaveProperty("state");
    expect(r.data).not.toHaveProperty("occupationCode");
  });

  it("gives an occupation its code and median wage", async () => {
    getEntityBySlug.mockResolvedValue({ ...adobe, slug: "software-developers", code: "15-1252", medianAnnualWage: 150000 });
    const r = await readEntity("occupation", "software-developers");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.occupationCode).toBe("15-1252");
    expect(r.data.medianAnnualWage).toBe(150000);
    expect(r.data).not.toHaveProperty("state");
  });

  it("gives a law firm its state", async () => {
    getEntityBySlug.mockResolvedValue({ ...adobe, slug: "fragomen", state: "NY" });
    const r = await readEntity("attorney", "fragomen");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.state).toBe("NY");
    expect(r.data).not.toHaveProperty("medianAnnualWage");
    // DOL names a firm only on a published decision, so its last year is decisions, never filings.
    expect(r.data.filingsLast12Months).toBeNull();
    expect(r.data.decidedInNewest12Months).toBe(300);
  });
});

describe("readCase, H-2A, H-2B and CW-1", () => {
  beforeEach(() => {
    for (const f of [seasonalLookup, seasonalDisclosed, seasonalRecord, seasonalPosting]) f.mockReset().mockResolvedValue(null);
  });

  it("answers a live H-2A case with the job DOL accepted, before any decision", async () => {
    seasonalLookup.mockResolvedValue({
      caseNumber: "H-300-26272-266803", status: "IN PROCESS", isFinal: false, filingDate: "2026-09-29",
      employerName: "MCRP Farms", jobTitle: "Farmworker", lastCheckedAt: "2026-10-03T12:00:00Z",
    });
    seasonalPosting.mockResolvedValue({
      caseNumber: "H-300-26272-266803", feed: "h2a", employerName: "MCRP Farms", jobTitle: "Farmworker",
      workers: 40, workersForeign: 40, beginDate: "2026-11-27", endDate: "2027-06-30", wage: 16.08, wageUnit: "HOUR",
      worksiteCity: "Danielsville", worksiteCounty: "Madison", worksiteState: "GA", jobOrderNumber: "JO-A-300-26271-264525",
      pwdNumber: null, submittedDate: "2026-09-29", acceptedDate: "2026-10-01",
    });
    const out = await readCase("H-300-26272-266803");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data).toMatchObject({ program: "seasonal", status: "IN PROCESS", isFinal: false, decision: null });
    expect(out.data.accepted).toMatchObject({ wage: 16.08, wageUnit: "HOUR", workBegins: "2026-11-27", jobOrderNumber: "JO-A-300-26271-264525" });
  });

  it("dates an evening check by its Eastern day", async () => {
    // 8:10 PM Eastern on December 22, already the 23rd in UTC.
    seasonalLookup.mockResolvedValue({
      caseNumber: "H-300-26272-266803", status: "IN PROCESS", isFinal: false, filingDate: "2026-09-29",
      employerName: "MCRP Farms", jobTitle: "Farmworker", lastCheckedAt: "2026-12-23T01:10:00Z",
    });
    const out = await readCase("H-300-26272-266803");
    expect(out).toMatchObject({ ok: true, data: { statusCheckedOn: "2026-12-22" }, meta: { asOf: "2026-12-22" } });
  });

  it("answers an H-2B wage request from DOL's prevailing wage file when no live row exists", async () => {
    seasonalRecord.mockResolvedValue({
      caseNumber: "P-400-25100-000001", status: "DETERMINATION ISSUED", receivedDate: "2025-04-10",
      decisionDate: "2025-06-02", employerName: "Shore Crabs LLC", employerSlug: "shore-crabs-llc",
      jobTitle: "Crab Picker", socTitle: "Meat, Poultry, and Fish Cutters", wage: 15.2, wageUnit: "HOUR",
      workers: null, workersCertified: null, beginDate: null, endDate: null, worksiteCity: "Hoopers Island",
      worksiteCounty: null, worksiteState: "MD", attorneyName: null, visaClass: "H-2B", sourceFile: "PW.xlsx",
    });
    const out = await readCase("P-400-25100-000001");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data).toMatchObject({ status: "DETERMINATION ISSUED", isFinal: true, employer: "Shore Crabs LLC", accepted: null });
    expect(out.data.decision).toMatchObject({ decisionDate: "2025-06-02", wage: 15.2, visaClass: "H-2B" });
  });

  it("is not found only when no source holds the case", async () => {
    const out = await readCase("C-500-26271-263466");
    expect(out.ok).toBe(false);
  });

  it("says it couldn't be read, never not found, when nothing was found and a published read failed", async () => {
    seasonalDisclosed.mockRejectedValue(new Error("turso query deadline"));
    expect(await readCase("C-500-26271-263466")).toMatchObject({ ok: false, status: 503, code: "unavailable" });
  });

  it("still answers from what was read when one published half failed", async () => {
    seasonalDisclosed.mockRejectedValue(new Error("turso query deadline"));
    seasonalLookup.mockResolvedValue({
      caseNumber: "H-300-26272-266803", status: "IN PROCESS", isFinal: false, filingDate: "2026-09-29",
      employerName: "MCRP Farms", jobTitle: "Farmworker", lastCheckedAt: "2026-10-03T12:00:00Z",
    });
    const out = await readCase("H-300-26272-266803");
    expect(out.ok).toBe(true);
  });
});

describe("readEstimate", () => {
  beforeEach(() => {
    lookupCase.mockReset();
    estimatePermCase.mockReset().mockReturnValue({ estimate: { kind: "no-date", note: "An appeal.", age: 270 }, casesAhead: null });
  });

  it("gives an appealed case the no-date answer, never 'decided' (live status wins over the published row)", async () => {
    lookupCase.mockResolvedValue({
      live: { isFinal: false, status: "RECONSIDERATION APPEALS", filingDate: "2025-01-10", lastCheckedAt: "2026-10-10T08:00:00Z" },
      decided: { status: "DENIED", decisionDate: "2025-09-01" },
    });
    const out = await readEstimate({ caseNumber: "G-100-25010-123456" });
    expect(out.ok).toBe(true);
    expect(out.ok && out.data.kind).toBe("no-date");
    expect(estimatePermCase).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: "RECONSIDERATION APPEALS" }), expect.any(String));
  });

  describe("for a wage request", () => {
    const request = { caseNumber: "P-100-26045-123456", status: "IN PROCESS", isFinal: false, filingDate: "2026-02-14", visaType: "PERM", lastCheckedAt: "2026-12-21T08:00:00Z" };
    const table = {
      frontier: { oewsMonth: "2026-01", nonOewsMonth: null },
      backlog: [{ month: "2026-01", remaining: 1000 }, { month: "2026-02", remaining: 4000 }],
      asOf: "2026-11-30",
      clearancePerMonth: 2000,
    };
    beforeEach(() => {
      pwdLookup.mockReset().mockResolvedValue(request);
      pwdDisclosed.mockReset().mockResolvedValue(null);
      pwdEst.mockReset().mockResolvedValue(table);
      pwdDay.mockReset().mockResolvedValue(null);
    });

    it("gives the month DOL's own table supports when our count is missing", async () => {
      const out = await readEstimate({ caseNumber: request.caseNumber });
      expect(out.ok && out.data).toMatchObject({ kind: "month", filingDate: "2026-02-14", estimatedMonth: expect.stringMatching(/^\d{4}-\d{2}$/) });
    });

    it("says 'decided' once DOL has answered, and refuses another visa's request", async () => {
      pwdLookup.mockResolvedValue({ ...request, status: "DETERMINATION ISSUED", isFinal: true });
      pwdDisclosed.mockResolvedValue({ status: "Determination Issued", decisionDate: "2026-09-01" });
      expect(await readEstimate({ caseNumber: request.caseNumber })).toMatchObject({ ok: true, data: { kind: "decided", decisionDate: "2026-09-01" } });
      pwdLookup.mockResolvedValue({ ...request, caseNumber: "P-200-26045-123456", visaType: "H-1B" });
      expect(await readEstimate({ caseNumber: "P-200-26045-123456" })).toMatchObject({ ok: false, status: 400 });
    });

    it("throws when what it needs can't be read, never 'no date'", async () => {
      pwdEst.mockRejectedValue(new Error("deadline"));
      await expect(readEstimate({ caseNumber: request.caseNumber })).rejects.toThrow("deadline");
    });
  });

  it("answers 'decided' for a case DOL has decided", async () => {
    lookupCase.mockResolvedValue({
      live: { isFinal: true, status: "CERTIFIED", filingDate: "2025-01-10", lastCheckedAt: "2026-10-10T08:00:00Z" },
      decided: { status: "CERTIFIED", decisionDate: "2025-09-01" },
    });
    const out = await readEstimate({ caseNumber: "G-100-25010-123456" });
    expect(out.ok && out.data.kind).toBe("decided");
  });

  it("answers 'decided' from the published row when DOL's live record has none", async () => {
    lookupCase.mockResolvedValue({ live: null, decided: { status: "CERTIFIED", decisionDate: "2025-09-01" } });
    const out = await readEstimate({ caseNumber: "G-100-25010-123456" });
    expect(out.ok && out.data.kind).toBe("decided");
  });
});

describe("readQueue", () => {
  beforeEach(() => {
    vi.mocked(getPermLine).mockReset().mockResolvedValue(null);
    vi.mocked(getObservedDays).mockReset().mockResolvedValue([]);
  });
  const pt = { permAsOf: "2026-11-01", permQueues: [], permAverageDays: [], pwdAsOf: "2026-11-01", pwdQueues: [], pwdPermBacklog: null };
  const pending = (out: Awaited<ReturnType<typeof readQueue>>) => (out.ok ? (out.data.perm as Record<string, unknown> | undefined) : undefined);

  it("sends no pending count, never an empty list, when the backlog can't be read", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getLiveBacklog).mockRejectedValue(new Error("fetch failed"));
    const out = await readQueue();
    expect(out.ok).toBe(true);
    expect(out.ok && out.data.pendingPermByFilingMonth).toBeNull();
    expect(pending(out)?.asOf).toBe("2026-11-01");
  });

  // DOL's own page stopped printing the month it's working on (Oct 31 2026), so `queues[].workingOnMonth` can be
  // empty. The answer carries the month by our own daily check, dated, and the oldest month still open.
  it("names the month DOL is deciding by our own check, and the oldest month still open", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getPermLine).mockResolvedValue({ month: "2026-02", asOf: "2026-11-12" } as never);
    vi.mocked(getLiveBacklog).mockResolvedValue([
      { month: "2025-12", total: 9000, decided: 8800, pending: 200, decidedPct: 97.8 },
      { month: "2026-01", total: 9000, decided: 6000, pending: 3000, decidedPct: 66.7 },
      { month: "2026-02", total: 9000, decided: 900, pending: 8100, decidedPct: 10 },
    ] as never);
    const out = await readQueue();
    expect(pending(out)?.decidingNow).toEqual({
      month: "2026-02",
      asOf: "2026-11-12",
      source: "PERM Tracker's check of DOL's case status",
    });
    expect(pending(out)?.oldestOpenMonth).toBe("2026-01");
    // The whole queue, added up here so no reader has to.
    expect(pending(out)?.pending).toBe(11_300);
  });

  // An assistant handed DOL's three averages and two months gave "10 to 12 months" for a PERM and swapped the wage sources.
  it("says how long each takes as the pages do: the newest month's median, DOL's newest average, each wage source's month", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue({
      ...pt,
      permAverageDays: [
        { determination: "Analyst Review", month: null, period: "Last 30 Days", calendarDays: 300 },
        { determination: "Analyst Review", month: null, period: "Last 180 Days", calendarDays: 360 },
      ],
      pwdQueues: [{ program: "PERM", oewsReceiptDate: "2026-08", nonOewsReceiptDate: "2026-07" }],
    } as never);
    vi.mocked(getLiveBacklog).mockResolvedValue([] as never);
    permWaits.mockResolvedValueOnce({ months: [{ m: "2026-11", p50: 250 }, { m: "2026-12", p50: 234 }] });
    pwdLine.mockResolvedValueOnce({ day: "2026-09-17", waitDays: 98, asOf: "2026-12-24" });
    const out = await readQueue();
    const perm = String(pending(out)?.howLong);
    expect(perm).toMatch(/decided in December 2026 had waited 7\.7 months .* average: 300 days/);
    expect(perm).not.toContain("360");
    const wage = String(out.ok && (out.data.prevailingWage as { howLong: string }).howLong);
    expect(wage).toMatch(/about 98 days now/);
    expect(wage).toMatch(/names August 2026\. .*\(OEWS\); those using another wage source are on July 2026/);
  });

  it("sends null for the month when our check can't be read, and keeps the rest", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getPermLine).mockRejectedValue(new Error("fetch failed"));
    vi.mocked(getLiveBacklog).mockRejectedValue(new Error("fetch failed"));
    const out = await readQueue();
    expect(out.ok).toBe(true);
    expect(pending(out)?.decidingNow).toBeNull();
    expect(pending(out)?.oldestOpenMonth).toBeNull();
    expect(pending(out)?.pending).toBeNull();
    expect(pending(out)?.asOf).toBe("2026-11-01");
  });

  it("sends each day's decisions newest first, and null when they can't be read", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getLiveBacklog).mockResolvedValue([] as never);
    const day = (date: string, total: number) => ({ date, total, certified: total, denied: 0, withdrawn: 0 });
    vi.mocked(getObservedDays).mockResolvedValueOnce([day("2026-12-21", 700), day("2026-12-22", 640)]);
    expect((pending(await readQueue())?.decidedByDay as { date: string }[]).map((d) => d.date)).toEqual(["2026-12-22", "2026-12-21"]);
    vi.mocked(getObservedDays).mockRejectedValueOnce(new Error("fetch failed"));
    expect(pending(await readQueue())?.decidedByDay).toBeNull();
  });

  it("marks the days DOL was closed, and says so when today is one", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getLiveBacklog).mockResolvedValue([] as never);
    const day = (date: string, total: number) => ({ date, total, certified: total, denied: 0, withdrawn: 0 });
    const at = async (now: string) => {
      vi.useFakeTimers({ now: new Date(now), toFake: ["Date"] });
      try {
        vi.mocked(getObservedDays).mockResolvedValueOnce([day("2026-12-18", 600), day("2026-12-19", 3)]);
        const got = await readQueue();
        return (got.ok ? got.data.perm : null) as { closedToday: string | null; decidedByDay: { date: string; closed: boolean }[] };
      } finally {
        vi.useRealTimers();
      }
    };
    const saturday = await at("2026-12-19T15:00:00Z");
    expect(saturday.decidedByDay.map((d) => [d.date, d.closed])).toEqual([["2026-12-19", true], ["2026-12-18", false]]);
    expect(saturday.closedToday).toBe("DOL is closed today, Saturday. 3 still came out.");
    expect((await at("2026-12-20T15:00:00Z")).closedToday).toBe("DOL is closed today, Sunday.");
    expect((await at("2026-12-21T15:00:00Z")).closedToday).toBeNull();
  });

  it("lists the pending months when it can", async () => {
    vi.mocked(getProcessingTimes).mockResolvedValue(pt as never);
    vi.mocked(getLiveBacklog).mockResolvedValue([{ month: "2025-01", total: 10, decided: 4, pending: 6 }] as never);
    const out = await readQueue();
    expect(out.ok && out.data.pendingPermByFilingMonth).toEqual([
      { month: "2025-01", filed: 10, decided: 4, pending: 6, inAnalystReview: null },
    ]);
  });
});

describe("findCases", () => {
  const filing = (n: number, employer: string, over: Record<string, unknown> = {}) => ({
    caseNumber: `G-100-26030-${String(n).padStart(6, "0")}`,
    status: "ANALYST REVIEW",
    employer,
    employerSlug: null,
    jobTitle: "Software Engineer",
    final: false,
    filedOn: "2026-01-30",
    ...over,
  });
  /** What the shared read answers (src/lib/findCase.ts). */
  const answer = (over: Record<string, unknown> = {}) => ({
    ok: true,
    answer: {
      program: "perm", by: "window", window: { from: "2026-01-30", to: "2026-01-30", assumed: false }, cases: [], matched: 0, ofEmployer: null,
      capped: false, period: { filed: 3, decided: 1, waiting: 2 }, close: [], firm: null, firmUnknown: false, decidedOnly: false,
      ...over,
    },
  });

  beforeEach(() => {
    findCase.mockReset().mockResolvedValue(answer());
  });

  it.each([
    ["one letter of a name", { employer: "g", filed: "2026-01-30" }, /employer must be 2 to 120/],
    ["a name past the length cap", { employer: "a".repeat(5000), filed: "2026-01-30" }, /employer must be 2 to 120/],
    ["one letter of a firm", { firm: "s" }, /firm must be 2 to 120/],
    ["a month for the day", { employer: "acme", filed: "2026-01" }, /filed must be the filing day/],
    ["a day with a time on it", { employer: "acme", filed: "2026-01-30T00:00" }, /filed must be the filing day/],
    ["a range end that isn't a day", { employer: "acme", from: "2026-01-05", to: "Jan 31" }, /from and to must be days/],
    ["one day and a range together", { employer: "acme", filed: "2026-01-30", from: "2026-01-01" }, /not both/],
    ["a program that isn't one", { employer: "acme", filed: "2026-01-30", program: "h1b" }, /program must be one of perm, pwd, lca, seasonal/],
    ["a job title past its cap", { employer: "acme", filed: "2026-01-30", job: "x".repeat(81) }, /job must be at most 80/],
  ])("refuses %s as a bad request, before any read", async (_label, args, message) => {
    const out = await findCases(args);
    expect(out).toMatchObject({ ok: false, status: 400, code: "bad_request" });
    expect(!out.ok && out.message).toMatch(message);
    expect(findCase).not.toHaveBeenCalled();
  });

  it("passes on the shared read's own refusal, in its words", async () => {
    findCase.mockResolvedValue({ ok: false, why: "nothing", message: "Give at least one of the employer's name, the job title, the law firm or a filing date." });
    const out = await findCases({});
    expect(out).toMatchObject({ ok: false, status: 400, code: "bad_request", message: "Give at least one of the employer's name, the job title, the law firm or a filing date." });
  });

  it("reads one day as before: that employer's cases with the day's totals, each case linked to its page", async () => {
    findCase.mockResolvedValue(
      answer({
        cases: [
          filing(1, "Acme Robotics, Inc.", { status: "CERTIFIED", final: true, decided: "2026-10-01", state: "WA", wageRequest: "P-100-25171-129387", firm: "Smith Immigration PC" }),
          filing(2, "ACME ROBOTICS INC", { jobTitle: "Controls Engineer" }),
        ],
        matched: 2,
        ofEmployer: 2,
      }),
    );
    const out = await findCases({ employer: " Acme Robotics ", filed: "2026-01-30" });
    // PERM unless another kind is asked for; one day is both ends of the window.
    expect(findCase).toHaveBeenCalledWith("perm", { employer: "Acme Robotics", title: "", firm: "", from: "2026-01-30", to: "2026-01-30", state: "", city: "", decidedFrom: "", decidedTo: "", wageMin: null, wageMax: null }, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(out.ok && out.data).toMatchObject({
      filed: "2026-01-30",
      program: "perm",
      readBy: "window",
      window: { from: "2026-01-30", to: "2026-01-30", assumed: false },
      day: { filed: 3, decided: 1, waiting: 2 },
      period: { filed: 3, decided: 1, waiting: 2 },
      matchedEmployer: 2,
      matched: 2,
      truncated: false,
      closeNames: [],
      lawFirm: null,
      lawFirmUnknown: false,
      decidedOnly: false,
      dayListCapped: false,
    });
    const cases = (out.ok ? out.data.cases : []) as Record<string, unknown>[];
    expect(cases[0]).toEqual({
      caseNumber: "G-100-26030-000001",
      status: "CERTIFIED",
      isFinal: true,
      employer: "Acme Robotics, Inc.",
      jobTitle: "Software Engineer",
      filedOn: "2026-01-30",
      decisionDate: "2026-10-01",
      firstSeenDecided: null,
      i140FileBy: "2027-03-29",
      worksiteState: "WA",
      wageRequest: "P-100-25171-129387",
      lawFirm: "Smith Immigration PC",
      url: "https://permtracker.app/perm-case-status?case=G-100-26030-000001",
    });
    expect(cases[1]).toMatchObject({ caseNumber: "G-100-26030-000002", decisionDate: null, worksiteState: null, wageRequest: null, lawFirm: null });
    expect(out.ok && out.meta.url).toBe("https://permtracker.app/perm-queue/2026-01/30");
  });

  it("takes a range of days, a job title and a law firm, for any kind of filing", async () => {
    findCase.mockResolvedValue(
      answer({
        program: "pwd", by: "index", window: { from: "2026-01-05", to: "2026-06-30", assumed: false }, cases: [filing(1, "Acme Robotics", { firm: "Smith Immigration PC" })], matched: 1,
        decidedOnly: true, capped: true, firm: { name: "Smith Immigration PC", slug: "smith-immigration-pc", alternatives: [{ name: "Smith Law LLC", slug: "smith-law-llc" }] },
      }),
    );
    const out = await findCases({ employer: "acme", from: "2026-01-05", to: "2026-06-30", program: "PWD", job: "controls", firm: "smith" });
    expect(findCase).toHaveBeenCalledWith("pwd", { employer: "acme", title: "controls", firm: "smith", from: "2026-01-05", to: "2026-06-30", state: "", city: "", decidedFrom: "", decidedTo: "", wageMin: null, wageMax: null }, expect.any(String));
    expect(out.ok && out.data).toMatchObject({
      program: "pwd", readBy: "index", matched: 1, decidedOnly: true, dayListCapped: true, truncated: true,
      lawFirm: { name: "Smith Immigration PC", alternatives: ["Smith Law LLC"] },
    });
    // A range has no one day's page: the answer points at the search for that employer.
    expect(out.ok && "filed" in out.data).toBe(false);
    expect(out.ok && "day" in out.data).toBe(false);
    expect(out.ok && out.meta.url).toBe("https://permtracker.app/case-search?q=acme");
  });

  it("needs no employer: a job title alone is an ask", async () => {
    findCase.mockResolvedValue(answer({ window: { from: "2026-08-11", to: "2026-11-10", assumed: true }, matched: 0 }));
    const out = await findCases({ job: "controls engineer" });
    expect(findCase).toHaveBeenCalledWith("perm", { employer: "", title: "controls engineer", firm: "", from: "", to: "", state: "", city: "", decidedFrom: "", decidedTo: "", wageMin: null, wageMax: null }, expect.any(String));
    expect(out.ok && out.data).toMatchObject({ window: { assumed: true } });
    expect(out.ok && out.meta.url).toBe("https://permtracker.app/case-search");
  });

  it("offers the close spellings that filed in those days when the name fits none", async () => {
    findCase.mockResolvedValue(answer({ ofEmployer: 0, close: [{ employer: "Acme Robotics, Inc.", cases: 2 }] }));
    const out = await findCases({ employer: "acmee robotcs", filed: "2026-01-30" });
    expect(out.ok && out.data).toMatchObject({ matched: 0, matchedEmployer: 0, cases: [], closeNames: [{ employer: "Acme Robotics, Inc.", cases: 2 }] });
  });

  it("lists the first fifty of a longer answer and says it was cut", async () => {
    findCase.mockResolvedValue(answer({ cases: Array.from({ length: 73 }, (_, i) => filing(i + 1, "Acme Robotics")), matched: 73, ofEmployer: 73 }));
    const out = await findCases({ employer: "acme", filed: "2026-01-30" });
    expect(out.ok && (out.data.cases as unknown[]).length).toBe(50);
    expect(out.ok && out.data).toMatchObject({ matched: 73, truncated: true });
  });

  it("throws when the record can't be read, so the route answers an error and never 'none'", async () => {
    findCase.mockRejectedValue(new Error("database is locked"));
    await expect(findCases({ employer: "acme", filed: "2026-01-30" })).rejects.toThrow("database is locked");
  });
});

describe("a seasonal application's date", () => {
  const row = { caseNumber: "C-500-26300-123456", status: "IN PROCESS", isFinal: false, filingDate: "2026-10-01", submittedDate: null, lastCheckedAt: null };
  const pct = { n: 900, p10: 20, p25: 40, p50: 60, p75: 80, p90: 100 };
  const cw1 = { asOf: "2026-10-01", "CW-1": { daysToDecision: pct, leadDays: null, decidedFrom: null, decidedTo: null, files: 4 } };
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-10-05T16:00:00Z") });
    seasonalLookup.mockReset().mockResolvedValue(row);
    seasonalRecord.mockReset().mockResolvedValue(null);
    seasonalPosting.mockReset().mockResolvedValue(null);
    timing.mockReset().mockResolvedValue(cw1);
    check.mockReset().mockResolvedValue({ "CW-1": { share: 0.5, cases: 2086, quarters: 6 } });
  });
  afterEach(() => vi.useRealTimers());
  const ask = (caseNumber: string) => readEstimate({ caseNumber });

  it("is the page's own, with what the test measured", async () => {
    expect(await ask(row.caseNumber)).toMatchObject({
      ok: true,
      data: { kind: "date", estimatedDate: "2026-11-30", earliest: "2026-11-10", latest: "2026-12-20" },
    });
    const got = await ask(row.caseNumber);
    expect(got.ok && got.data.caveats).toEqual([
      "The range is the middle half of past decisions. Tested on 2,086 CW-1 applications DOL has finished, the middle half of past decisions held 50% of the later ones.",
    ]);
  });

  it("isn't given where the test doesn't support it, or hasn't run", async () => {
    check.mockResolvedValue({ "CW-1": { share: 0.21, cases: 2086, quarters: 6 } });
    const weak = await ask(row.caseNumber);
    expect(weak).toMatchObject({ ok: true, data: { kind: "none" } });
    expect(weak.ok && weak.data.note).toMatch(/held 21%.*too few/);
    expect(weak.ok && weak.data.estimatedDate).toBeUndefined();
    check.mockResolvedValue(null);
    expect(await ask(row.caseNumber)).toMatchObject({ ok: true, data: { kind: "none" } });
  });

  it("is no record only when every read answered", async () => {
    seasonalLookup.mockResolvedValue(null);
    seasonalDisclosed.mockReset().mockResolvedValue(null);
    expect(await ask(row.caseNumber)).toMatchObject({ ok: false, status: 404 });
    seasonalDisclosed.mockRejectedValue(new Error("deadline"));
    await expect(ask(row.caseNumber)).rejects.toThrow("deadline");
  });

  it("is never given for a wage request, a job order, an appeal or a decided case", async () => {
    for (const caseNumber of ["P-400-26270-123456", "JO-A-300-26270-123456"]) {
      seasonalLookup.mockResolvedValue({ ...row, caseNumber });
      expect(await ask(caseNumber), caseNumber).toMatchObject({ ok: true, data: { kind: "none" } });
    }
    seasonalLookup.mockResolvedValue({ ...row, status: "CENTRAL OFFICE - APPEAL" });
    expect(await ask(row.caseNumber)).toMatchObject({ data: { kind: "none" } });
    seasonalLookup.mockResolvedValue({ ...row, status: "FULL CERTIFICATION", isFinal: true });
    expect(await ask(row.caseNumber)).toMatchObject({ data: { kind: "decided", status: "FULL CERTIFICATION" } });
  });
});
