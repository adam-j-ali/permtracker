import { beforeEach, describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => ({
  getConsularIndex: vi.fn(),
  getEoirCourts: vi.fn(),
  doc: vi.fn(),
  getOfficeSummary: vi.fn(),
  getI485OfficeQuarters: vi.fn(),
  getN400OfficeQuarters: vi.fn(),
  getPostedHistory: vi.fn(),
  getUscisPosted: vi.fn(),
  getTpsApplications: vi.fn(),
  getUscisFormQuarter: vi.fn(),
  refusalSummary: vi.fn(),
  refusalsYear: vi.fn(),
}));
vi.mock("@/lib/db/consularPosts", () => ({ getConsularIndex: reads.getConsularIndex, getWorkPosts: vi.fn(async () => [{ key: "hyderabad", slug: "hyderabad", name: "Hyderabad" }]) }));
vi.mock("@/lib/db/eoirCourts", () => ({ getEoirCourts: reads.getEoirCourts }));
vi.mock("@/lib/db/visaHolds", () => ({ getVisaHolds: async () => null }));
vi.mock("@/lib/db/visaWaits", () => ({
  getVisaWaits: async () => ({
    readings: ["2026-12-05"],
    newest: [{ post: "Hyderabad", visaClass: "H,L,O,P,Q", measure: "next", waitText: "2.5 Months", kind: "value", amount: 2.5, unit: "month", bound: null, days: 75 }],
    history: [],
  }),
}));
vi.mock("@/lib/db/publicData", () => ({ doc: reads.doc }));
vi.mock("@/lib/db/nivIssuances", () => ({ postNiv: async () => null }));
vi.mock("@/lib/db/visaRefusals", () => ({ refusalSummary: reads.refusalSummary, refusalsYear: reads.refusalsYear }));
vi.mock("@/lib/db/uscisFigures", () => ({ getTpsApplications: reads.getTpsApplications }));
vi.mock("@/lib/db/reportedSummary", () => ({ getOfficeSummary: reads.getOfficeSummary }));
vi.mock("@/lib/db/uscisQuarterly", () => ({ getI485OfficeQuarters: reads.getI485OfficeQuarters, getN400OfficeQuarters: reads.getN400OfficeQuarters, getI130OfficeQuarters: async () => null, getUscisFormQuarter: reads.getUscisFormQuarter }));
vi.mock("@/lib/db/uscisPosted", () => ({ getPostedHistory: reads.getPostedHistory, getUscisPosted: reads.getUscisPosted, getPostedPair: async () => null }));

vi.mock("@/lib/db/uscisDecisions", () => ({ getTwoWeeks: async () => null }));

vi.mock("@/lib/db/uscisSample", () => ({ getSampleMonths: async () => null, getSamplePremium: async () => null }));

const { POST } = await import("../route");

const SECRET = "test-secret-value";
const call = (body: unknown, secret: string | null = SECRET) =>
  POST(
    new Request("http://localhost/api/telegram-lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(secret === null ? {} : { "x-revalidate-secret": secret }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const answer = async (body: unknown) => {
  const res = await call(body);
  return { status: res.status, body: (await res.json()) as { answer?: Record<string, unknown> } };
};

beforeEach(() => {
  vi.stubEnv("REVALIDATE_SECRET", SECRET);
  reads.getUscisPosted.mockResolvedValue({
    published: "2026-12-09",
    postings: ["2026-12-09"],
    newest: [{ form: "I-485", subtype: "131A", office: "FOD", posted: 8, postedText: null, requestDate: null, label: null, officeLabel: null }],
    series: [],
    longestGapDays: null,
    project: "",
  });
  reads.getPostedHistory.mockResolvedValue([]);
  reads.getOfficeSummary.mockResolvedValue(null);
  reads.getI485OfficeQuarters.mockResolvedValue([]);
  reads.getN400OfficeQuarters.mockResolvedValue({ newest: null, rows: [] });
  reads.getConsularIndex.mockResolvedValue({
    asOf: "2026-12-01",
    readings: ["2026-12-01"],
    issuedFrom: "2025-10",
    issuedTo: "2026-09",
    posts: [
      {
        key: "mumbai",
        slug: "mumbai",
        name: "Mumbai",
        now: { employment: { printed: "Mar-2025", month: "2025-03" }, family: { printed: "", month: null }, immediate: { printed: "", month: null } },
        issued: 100,
        employment: 40,
      },
    ],
  });
  reads.refusalSummary.mockResolvedValue(null);
  reads.refusalsYear.mockResolvedValue([]);
  reads.doc.mockResolvedValue({ readings: [{ asOf: "2026-12-14", createdThrough: "2026-12-05", reviewedThrough: "2026-10-06", creationLagDays: 9, reviewLagDays: 69 }] });
});

describe("POST /api/telegram-lookup", () => {
  it("refuses no secret, a wrong one, and a server without one, before reading anything", async () => {
    expect((await call({ kind: "nvc" }, null)).status).toBe(403);
    expect((await call({ kind: "nvc" }, "wrong")).status).toBe(403);
    vi.stubEnv("REVALIDATE_SECRET", "");
    expect((await call({ kind: "nvc" })).status).toBe(403);
    expect(reads.doc).not.toHaveBeenCalled();
  });

  it("refuses a body that isn't a kind and a few words", async () => {
    for (const body of ["not json", { kind: "weather", q: "x" }, { kind: "office" }, { kind: "office", q: "x".repeat(61) }, { kind: "consulate", q: 7 }]) {
      expect((await call(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await call("x".repeat(2000))).status).toBe(400);
  });

  it("answers an office by its code, with USCIS's posted time first and the office's page", async () => {
    const { status, body } = await answer({ kind: "office", q: "har" });
    expect(status).toBe(200);
    expect(body.answer).toMatchObject({
      found: true,
      title: "Hartford, Connecticut",
      lines: ["USCIS posts 8 months for employment-based I-485s at every field office, as of December 9, 2026."],
      link: { path: "/i485-by-field-office/hartford-connecticut" },
    });
    expect(reads.getPostedHistory).toHaveBeenCalledWith("I-485", "131A-FAM", "HAR");
  });

  it("answers the offices a name could be without reading any office's figures", async () => {
    const { body } = await answer({ kind: "office", q: "Portland" });
    expect(body.answer).toMatchObject({ found: false, why: "several", choices: ["Portland, Maine", "Portland, Oregon"] });
    expect(reads.getUscisPosted).not.toHaveBeenCalled();
  });

  it("answers a consulate and NVC", async () => {
    expect((await answer({ kind: "consulate", q: "mumbay" })).body.answer).toMatchObject({ found: true, title: "Mumbai, India", link: { path: "/consular-posts/mumbai" } });
    const hyderabad = (await answer({ kind: "consulate", q: "Hyderabad" })).body.answer;
    expect(hyderabad).toMatchObject({ found: true, title: "Hyderabad, India", link: { path: "/consular-posts/hyderabad" } });
    expect(JSON.stringify(hyderabad)).toContain("work visa 2.5 months");
    expect((await answer({ kind: "nvc" })).body.answer).toMatchObject({ found: true, lines: [expect.stringMatching(/^Creating cases USCIS sent on December 5, 2026/), expect.any(String), expect.any(String)] });
  });

  it("answers TPS applications waiting and the median, each with its quarter", async () => {
    reads.getTpsApplications.mockResolvedValue({
      history: [{ measure: "pending", span: "quarter", period: "2026Q4", kind: "counted", value: 223093, report: { quarterEnd: "2026-09-30" } }],
    });
    reads.getUscisFormQuarter.mockResolvedValue({ quarterEnd: "2026-09-30", forms: [{ form: "I-821", title: "TPS", medianMonths: 18.7 }] });
    const { body } = await answer({ kind: "tps" });
    const said = JSON.stringify(body.answer);
    expect(said).toContain("223,093 TPS applications");
    expect(said).toContain("quarter to September 30, 2026");
    expect(said).toContain("18.7 months");
    reads.getTpsApplications.mockResolvedValue(null);
    expect((await call({ kind: "tps" })).status).toBe(503);
  });

  it("answers the top three grounds for each kind of visa in State's newest year, and 503 with no table", async () => {
    const row = (code: string, ivFound: number, nivFound: number, line: number) => ({ fy: 2024, line, code, ground: `Ground ${code}`, ivFound, nivFound, ivOvercome: 0, nivOvercome: 0 });
    reads.refusalSummary.mockResolvedValue({ newest: 2024, totals: {} });
    reads.refusalsYear.mockResolvedValue([row("A", 4, 1, 1), row("B", 3, 2, 2), row("C", 2, 3, 3), row("D", 1, 4, 4)]);
    const { body } = await answer({ kind: "refusals" });
    expect(body.answer).toMatchObject({ title: "Why visas were refused, FY2024", link: { path: "/visa-refusals" } });
    const lines = (body.answer as { lines: string[] }).lines;
    expect(lines[0]).toBe("Immigrant visas, FY2024: A ground A (4); B ground B (3); C ground C (2).");
    expect(lines[1]).toBe("Nonimmigrant visas, FY2024: D ground D (4); C ground C (3); B ground B (2).");
    reads.refusalSummary.mockResolvedValue(null);
    expect((await call({ kind: "refusals" })).status).toBe(503);
  });

  it("answers 503 when a reading the answer needs fails, never a place it doesn't know", async () => {
    reads.getConsularIndex.mockRejectedValue(new Error("sqld down"));
    expect((await call({ kind: "consulate", q: "Mumbai" })).status).toBe(503);
    reads.getUscisPosted.mockRejectedValue(new Error("sqld down"));
    expect((await call({ kind: "office", q: "Hartford" })).status).toBe(503);
    reads.doc.mockRejectedValue(new Error("sqld down"));
    expect((await call({ kind: "nvc" })).status).toBe(503);
  });

  it("answers 503, never no such court, when the court figures can't be read", async () => {
    reads.getEoirCourts.mockResolvedValue(null);
    expect((await call({ kind: "court", q: "Miami" })).status).toBe(503);
  });

  it("does without people's reports when they can't be read", async () => {
    reads.getOfficeSummary.mockRejectedValue(new Error("not built"));
    const { status, body } = await answer({ kind: "office", q: "Hartford" });
    expect(status).toBe(200);
    expect(body.answer).toMatchObject({ found: true });
  });
});

describe("/h1b", () => {
  it("answers the six years from the chat's own dates, with no table read", async () => {
    const { status, body } = await answer({ kind: "h1b", q: "2023-03-01 10" });
    expect(status).toBe(200);
    expect((body.answer?.lines as string[])[0]).toContain("March 10, 2029");
    expect((await answer({ kind: "h1b", q: "2023-02-30" })).body.answer?.lines).toEqual([expect.stringContaining("Send your first day")]);
  });
});
