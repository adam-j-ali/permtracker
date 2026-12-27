import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { makeCaseFile } from "@/lib/search/__tests__/courtCasesFixture";
import { makeCounts } from "@/lib/search/__tests__/courtsFixture";

/**
 * /api/search with the immigration courts picked (Dec 14 2026): the decision counts read through the site's own client
 * (mocked here to SQLite, over the tables the monthly court load writes), each value named, each court and judge with
 * its page, a CSV of the view, and no DOL view asked when the courts are picked alone.
 */

const db = new DatabaseSync(":memory:");
makeCounts(db);
const outcomes = { removal: 0, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0, other: 0 };
const court = (code: string, name: string) => ({
  code, name, city: null, state: null, pending: 10, received_by_fy: {}, completed_by_fy: { "2026": 5 }, median_days: null,
  outcomes, in_absentia: null, represented_share: null, asylum: null,
});
const source = { page: "https://www.justice.gov/eoir/foia-library-0", url: "", bytes: 1, last_modified: "", folder: "" };
db.exec("CREATE TABLE perm_docs (key TEXT PRIMARY KEY, json TEXT, computed_at INTEGER)");
db.prepare("INSERT INTO perm_docs VALUES (?, ?, 0)").run(
  "eoir_courts",
  JSON.stringify({ as_of: "2026-12-01", fy: 2026, source, national: { ...court("", ""), decisions: 31 }, courts: [court("ATL", "ATLANTA, GEORGIA"), court("MIA", "MIAMI, FLORIDA")] }),
);
db.prepare("INSERT INTO perm_docs VALUES (?, ?, 0)").run(
  "eoir_judges",
  JSON.stringify({ as_of: "2026-12-01", fy: 2026, source, judges: [{ code: "J1", name: "GARCIA, MARIA", active: true, court: "ATL", decisions: 12, outcomes, in_absentia: null, decisions_by_fy: {} }] }),
);
const missing = { current: false };
const caseFile = new DatabaseSync(":memory:");
makeCaseFile(caseFile);
const fileGone = { current: false };

vi.mock("@/lib/db/client", () => {
  const rows = vi.fn(async (sql: string, args: unknown[] = []) => {
    if (missing.current && /eoir_decision/.test(sql)) throw new Error("SQLITE_ERROR: no such table: eoir_decision_names");
    return db.prepare(sql).all(...(args as never[]));
  });
  return { rows, one: async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] ?? null };
});

vi.mock("@/lib/db/localReads", async (original) => ({
  ...(await original<typeof import("@/lib/db/localReads")>()),
  localRead: async (path: string, sql: string, args: unknown[]) => {
    if (fileGone.current) throw new Error(`local read failed: ENOENT: no such file or directory, stat '${path}'`);
    const statement = caseFile.prepare(sql);
    statement.setReturnArrays(true);
    return { columns: statement.columns().map((c) => c.name), rows: statement.all(...(args as never[])) };
  },
}));

const { GET } = await import("../route");
const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { resetCourtCachesForTests } = await import("@/lib/db/eoirDecisions");

afterAll(() => db.close());

const get = (qs: string) => new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": "203.0.113.7" } });

describe("GET /api/search, the immigration courts", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    missing.current = false;
    resetListPagingForTests();
    clearSearchAnswers();
    resetCourtCachesForTests();
  });

  it("counts the decisions grouped as asked, each value named and each court with its page", async () => {
    const r = await GET(get("view=courts&programs=courts&group_by=court"));
    expect(r.status).toBe(200);
    const body = (await r.json()) as {
      rows: { key: Record<string, string>; decisions: number }[];
      groups: number;
      total: { decisions: number };
      names: { dim: string; code: string; label: string; href?: string }[];
      query: string;
    };
    expect(body.rows.map((x) => [x.key.court, x.decisions])).toEqual([
      ["MIA", 17],
      ["ATL", 14],
    ]);
    expect([body.groups, body.total.decisions]).toEqual([2, 31]);
    expect(body.names).toContainEqual({ dim: "court", code: "ATL", label: "Atlanta, Georgia", href: "/immigration-courts/atlanta-georgia" });
    expect(body.query).toBe("programs=courts&group_by=court");
  });

  it("writes the view on screen as a file", async () => {
    const r = await GET(get("view=courts&format=csv&group_by=judge&judge=~garcia"));
    expect(r.headers.get("content-type")).toContain("text/csv");
    const lines = (await r.text()).trim().split("\n");
    expect(lines[0]).toMatch(/^Judge code,Judge,Decisions,/);
    expect(lines.slice(1).map((l) => l.split(",").slice(0, 3).join(","))).toEqual(["J1,Maria Garcia,13"]);
  });

  it("finds courts and judges by any part of the name, with their pages", async () => {
    const body = (await (await GET(get("view=court-names&q=garc"))).json()) as { names: { dim: string; label: string; href?: string }[] };
    expect(body.names).toEqual([{ dim: "judge", code: "J1", label: "Maria Garcia", href: "/immigration-judges/maria-garcia" }]);
  });

  it("asks no DOL view when the courts are picked alone: their decisions are never listed as cases", async () => {
    // No case index exists here: a DOL read would fail the request.
    const r = await GET(get("programs=courts&judge=J1"));
    expect(r.status).toBe(200);
    const body = (await r.json()) as { rows: unknown[]; total: number; refused: string[] };
    expect([body.rows, body.total]).toEqual([[], 0]);
    expect(body.refused.some((s) => s.includes("view=courts"))).toBe(true);
    expect((await GET(get("programs=courts&view=compare"))).status).toBe(400);
  });

  it("says in words, never as nothing, when the counts aren't loaded yet", async () => {
    missing.current = true;
    const r = await GET(get("view=courts&programs=courts"));
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: string }).error).toMatch(/being added to search/);
  });

  it("asks for the courts before counting them", async () => {
    expect((await GET(get("view=courts&programs=perm"))).status).toBe(400);
  });
});

describe("GET /api/search, the court cases one by one", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    vi.stubEnv("DATABASE_COURTS_LOCAL_PATH", "/courts.db");
    fileGone.current = false;
    resetListPagingForTests();
    resetCourtCachesForTests();
  });

  it("lists a court's cases with their names, kept out of search engines", async () => {
    const r = await GET(get("view=court-cases&court_cases=decided&court=MIA"));
    expect(r.status).toBe(200);
    expect(r.headers.get("x-robots-tag")).toBe("noindex");
    const body = (await r.json()) as { rows: { decided: string; judge: string }[]; total: number; names: { code: string; label: string }[]; query: string };
    expect(body.rows.map((x) => [x.decided, x.judge])).toEqual([["2026-03-02", ""], ["2026-03-02", "J1"]]);
    expect(body.total).toBe(2);
    expect(body.names).toContainEqual({ dim: "judge", code: "J1", label: "Maria Garcia", href: "/immigration-judges/maria-garcia" });
    expect(body.query).toBe("programs=courts&court=MIA&court_cases=decided");
  });

  it("asks for something to narrow by before a list or a file", async () => {
    expect((await (await GET(get("view=court-cases&court_cases=waiting"))).json()) as object).toMatchObject({ needs: true, rows: [] });
    expect((await GET(get("view=court-cases&court_cases=waiting&format=csv"))).status).toBe(400);
    expect((await GET(get("view=court-cases&court=MIA"))).status).toBe(400);
  });

  it("writes the list as a file", async () => {
    const r = await GET(get("view=court-cases&court_cases=waiting&court=MIA&format=csv"));
    expect([r.headers.get("content-type"), r.headers.get("x-robots-tag")]).toEqual(["text/csv; charset=utf-8", "noindex"]);
    expect((await r.text()).trim().split("\n")).toHaveLength(4);
  });

  it("charges its rows to the reader's allowance, a list and a file alike", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await GET(get("view=court-cases&court_cases=waiting&court=MIA&format=csv"))).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses.slice(10)).toEqual([429, 429]);
  });

  it("says the cases are being added while there's no file, never that there are none", async () => {
    fileGone.current = true;
    const gone = await GET(get("view=court-cases&court_cases=decided&court=MIA"));
    vi.stubEnv("DATABASE_COURTS_LOCAL_PATH", "");
    const unset = await GET(get("view=court-cases&court_cases=decided&court=MIA"));
    for (const r of [gone, unset]) {
      expect([r.status, r.headers.get("cache-control")]).toEqual([503, "no-store"]);
      expect(((await r.json()) as { error: string }).error).toMatch(/being added/);
    }
  });
});
