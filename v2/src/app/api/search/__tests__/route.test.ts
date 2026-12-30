import { searchFallback } from "@/lib/db/lcaRoute";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS } from "@/lib/search/__tests__/fixture";
import { RECEIPT_INDEXES } from "@/lib/search/sortIndexes";

/**
 * /api/search over the shared test index: the main database's cases and the LCAs in a database of their own, read
 * through the same client the site uses (mocked here to SQLite), so the route, the parser, the planner and the engine
 * run whole.
 */

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
makeIndex(main, [
  { table: "case_search", rows: ROWS },
  { table: "uscis_receipts", rows: RECEIPT_ROWS },
]);
makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
// Each sort's index and the receipts' own, as the builder's --indexes makes them.
makeSortIndexes(main, "case_search");
makeSortIndexes(main, "uscis_receipts");
makeSortIndexes(lca, "lca_search");
// The occupation pages an old link may name, by the slug their pages use.
main.exec("CREATE TABLE perm_entities (kind TEXT, slug TEXT, code TEXT)");
main.exec("INSERT INTO perm_entities VALUES ('occupation', 'software-developers', '15-1252.00')");
// The index's run record: its nightly build, then a catch-up, then a failed catch-up that must not count.
main.exec("CREATE TABLE ingest_runs (script TEXT, status TEXT, finished_at INTEGER)");
main.exec(
  "INSERT INTO ingest_runs VALUES ('build_case_index.py', 'ok', 1796200000000), " +
    "('build_case_index.py --changed-since-hours', 'ok', 1796225520000), " +
    "('build_case_index.py --changed-since-hours', 'error', 1796225999000), ('other.py', 'ok', 1796299999000)",
);
// DOL's live record of wage requests, for how long a case has held its status: the wage request 04 changed on Aug 1.
main.exec(
  "CREATE TABLE pwd_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, current_status TEXT, is_final INTEGER, " +
    "employer_name TEXT, employer_slug TEXT, job_title TEXT, visa_type TEXT, submitted_date TEXT, first_seen_at TEXT, last_checked_at TEXT)",
);
main.exec(
  "INSERT INTO pwd_case_status VALUES ('P-100-26050-000004', '2026-02-19', 'DETERMINATION ISSUED', 1, 'Acme Corp', 'acme-corp', " +
    "'Software Engineer', 'PERM', NULL, '2026-02-25T12:00:00.000Z', '2026-08-01T15:00:00.000Z')",
);
// DOL's decided PERM file, for the wage request each case used.
main.exec("CREATE TABLE perm_cases (case_number TEXT PRIMARY KEY, pwd_number TEXT)");
main.exec("CREATE INDEX idx_pc_pwd_number ON perm_cases (pwd_number)");
main.exec("INSERT INTO perm_cases VALUES ('G-100-26045-000001', 'P-100-26050-000004'), ('G-100-26101-000003', 'P-100-26050-009999')");
// The sample's own table, where a receipt's last check is read from as the page is shown (not from the search's copy,
// which holds the older day the fixture packs).
main.exec("CREATE TABLE uscis_sample_cases (receipt TEXT PRIMARY KEY, checked_on TEXT)");
main.exec("INSERT INTO uscis_sample_cases VALUES ('IOE0000000002', '2026-12-01')");
const failing: { current: boolean; how?: string; checkedDays?: boolean } = { current: false };

vi.mock("@/lib/db/client", () => ({
  rows: vi.fn(async (sql: string, args: unknown[] = []) => {
    if (failing.current || (failing.checkedDays && sql.includes("uscis_sample_cases"))) throw new Error(failing.how ?? "db down");
    // Each half where the site's own rule sends it while the index has no database of its own.
    return (searchFallback(sql) === "lca" ? lca : main).prepare(sql).all(...(args as never[]));
  }),
}));

const { tooBroadWords } = await import("@/lib/search/tooBroad");
const { GET } = await import("../route");
const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests, LIST_ROWS } = await import("@/lib/net/deepPaging");
const { rows } = await import("@/lib/db/client");
const { forgetTableColumns } = await import("@/lib/db/tableColumns");

afterAll(() => {
  main.close();
  lca.close();
});

const get = (qs: string, ip = "203.0.113.9") =>
  new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": ip } });
const json = async (r: Response) => (await r.json()) as Record<string, unknown> & { rows: { caseNumber: string }[] };

describe("GET /api/search", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    failing.current = false;
    failing.how = undefined;
    failing.checkedDays = false;
    resetListPagingForTests();
    clearSearchAnswers();
  });

  it("lists the PERM case that used a wage request beside the request, and says why it's there", async () => {
    for (const qs of ["q=P-100-26050-000004", "numbers=P-100-26050-000004"]) {
      const body = await json(await GET(get(qs)));
      expect(body.rows.map((r) => r.caseNumber).sort(), qs).toEqual(["G-100-26045-000001", "P-100-26050-000004"]);
      expect(body.linked, qs).toEqual(["PERM case G-100-26045-000001 used wage request P-100-26050-000004, so it's listed too"]);
      expect(String(body.query), qs).not.toContain("G-100");
    }
    const alone = await json(await GET(get("q=G-100-26045-000001")));
    expect(alone.rows).toHaveLength(1);
    expect(alone.linked).toBeUndefined();
  });

  it("answers nothing until it's switched on, so no data is served before its guards are in place", async () => {
    vi.stubEnv("SEARCH_API", "");
    expect((await GET(get("programs=perm"))).status).toBe(404);
  });

  it("answers the owner's example: certified PERM cases filed from April 2026 on, no employer needed", async () => {
    const r = await GET(get("programs=perm&groups=approved&filed_from=2026-04"));
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body.rows.map((x) => x.caseNumber)).toEqual(["G-100-26120-000010"]);
    expect(body.total).toBe(1);
    expect(body.query).toBe("programs=perm&groups=approved&filed_from=2026-04-01");
  });

  it("says when the index was last brought up to date, with every list, count and comparison", async () => {
    for (const qs of ["programs=perm", "programs=perm&view=series&grain=month", "programs=perm&view=compare&grain=month"]) {
      const body = await json(await GET(get(qs)));
      expect(body.updatedAt, qs).toBe(1796225520000);
    }
  });

  it("answers one page across both databases with the total over both", async () => {
    const body = await json(await GET(get("per=5&sort=wage-desc")));
    expect(body.rows).toHaveLength(5);
    expect(body.total).toBe(11);
    expect(body.rows[0]).toMatchObject({ caseNumber: "G-100-26120-000010", program: "perm", wageYearly: 200000 });
    expect(body.rows[1]).toMatchObject({ caseNumber: "I-200-26100-000011", program: "lca", sources: ["file"] });
  });

  it("says in words what it couldn't read, and searches the rest", async () => {
    const body = await json(await GET(get("programs=perm,nonsense&state=CA")));
    expect((body.refused as string[]).join(" ")).toMatch(/nonsense/);
    expect(body.total).toBe(3);
  });

  it("sends a case number straight to its case", async () => {
    const body = await json(await GET(get("q=G-100-26045-000001")));
    expect(body.direct).toEqual({ caseNumber: "G-100-26045-000001", kind: "dol" });
  });

  it("answers counts by period, the period in progress marked", async () => {
    const body = (await (await GET(get("view=series&grain=quarter&lens=decided&programs=perm&decided_from=2026-01-01&decided_to=2026-12-31"))).json()) as {
      points: { label: string; total: number }[];
    };
    expect(body.points.map((p) => `${p.label} ${p.total}`)).toEqual([
      "Jan to Mar 2026 0",
      "Apr to Jun 2026 0",
      "Jul to Sep 2026 2",
      "Oct to Dec 2026 2",
    ]);
  });

  it("answers each filter value's count", async () => {
    const body = (await (await GET(get("view=facets&field=state"))).json()) as { values: { value: string; n: number }[] };
    expect(body.values[0]).toEqual({ value: "CA", n: 5 });
  });

  it("answers a comparison: two periods counted by status, and the change as a number and a percent", async () => {
    const body = (await (await GET(get("view=compare&preset=previous&grain=month&lens=filed&focus=2026-04-15"))).json()) as {
      label: string;
      base: { total: number };
      against: { total: number };
      change: { total: { delta: number; pct: number } };
    };
    expect(body.label).toBe("Apr 2026 vs Mar 2026");
    expect([body.base.total, body.against.total]).toEqual([4, 1]);
    expect(body.change.total).toMatchObject({ delta: 3, pct: 300 });
  });

  it("reads an old link's occupation page as its job code", async () => {
    const body = await json(await GET(get("occupation=software-developers")));
    expect(body.query).toBe("soc=15-1252");
    expect(body.rows.map((r) => r.caseNumber)).toEqual(["G-100-26045-000001"]);
    const unknown = await json(await GET(get("occupation=no-such-job&programs=perm")));
    expect((unknown.refused as string[]).join(" ")).toMatch(/no-such-job/);
    expect(unknown.total).toBe(6);
  });

  it("refuses an unknown view, grain, lens, field or comparison with a 400 in words", async () => {
    for (const qs of [
      "view=everything",
      "view=series&grain=decade",
      "view=series&lens=sideways",
      "view=facets&field=wage",
      "view=compare&preset=sideways",
      "view=compare&preset=previous&focus=2099-01-01",
    ]) {
      const r = await GET(get(qs));
      expect(r.status, qs).toBe(400);
      expect(((await r.json()) as { error: string }).error.length).toBeGreaterThan(10);
    }
  });

  it("counts each page against the reader's address and says when to come back", async () => {
    const allowed = LIST_ROWS.caseSearch.hour;
    let r: Response | null = null;
    for (let i = 0; i < Math.ceil(allowed / 100) + 1; i++) r = await GET(get("per=100"));
    expect(r!.status).toBe(429);
    expect(r!.headers.get("Retry-After")).toBeTruthy();
    // Another address is untouched.
    expect((await GET(get("per=100", "198.51.100.4"))).status).toBe(200);
  });

  // Dec 9 2026: the boards' lists became this one, and each row keeps what they showed.
  it("carries each case's occupation, visa and wage as filed, and how long a wage request has held its status", async () => {
    const perm = (await json(await GET(get("programs=perm&employer=acme-corp&sort=filed-asc")))).rows[0] as Record<string, unknown>;
    expect(perm).toMatchObject({ caseNumber: "G-100-26045-000001", soc: "15-1252", firm: "Fragomen", firmSlug: "fragomen" });
    const pwd = (await json(await GET(get("programs=pwd")))).rows[0] as Record<string, unknown>;
    expect(pwd).toMatchObject({ caseNumber: "P-100-26050-000004", since: "2026-08-01", sinceOrEarlier: false });
    // A case DOL's live record doesn't hold has no such line.
    const h2a = (await json(await GET(get("programs=h2a")))).rows[0] as Record<string, unknown>;
    expect(h2a.since).toBeUndefined();
  });

  it("lists the cases all the same when the live record can't be read for their status days", async () => {
    main.exec("ALTER TABLE pwd_case_status RENAME TO pwd_case_status_away");
    try {
      const r = await GET(get("programs=pwd"));
      expect(r.status).toBe(200);
      const body = await json(r);
      expect(body.rows.map((x) => x.caseNumber)).toEqual(["P-100-26050-000004"]);
      expect((body.rows[0] as Record<string, unknown>).since).toBeUndefined();
    } finally {
      main.exec("ALTER TABLE pwd_case_status_away RENAME TO pwd_case_status");
    }
  });

  it("a failed read is a 503, never an empty answer that reads as no cases", async () => {
    failing.current = true;
    const r = await GET(get("programs=perm"));
    expect(r.status).toBe(503);
    const { error } = (await r.json()) as { error: string };
    expect(error).toMatch(/^DOL's case records couldn't be read just now/);
    expect(error).not.toMatch(/case_search/);
  });

  it("a search that ran out of time says it was too broad and what finishes, never that nothing matches; one that only waited doesn't", async () => {
    failing.current = true;
    const said = async (how: string, search: string) => {
      failing.how = how;
      const r = await GET(get(search));
      expect(r.status).toBe(503);
      return ((await r.json()) as { error: string }).error;
    };
    const ran = "database query deadline (20000ms, local read ran 20.0 s after waiting 0.0 s): SELECT 1";
    expect(await said(ran, "programs=lca&q=senior+data+engineer")).toBe(tooBroadWords({ text: "senior data engineer" }));
    expect(await said(ran, "programs=lca&sort=wage-desc")).toBe(tooBroadWords({ text: null }));
    const waited = "database query deadline (20000ms, local read never started, waited 20.0 s, 9 more waiting): SELECT 1";
    expect(await said(waited, "programs=lca&q=senior+data+engineer")).toMatch(/couldn't be read just now/);
    for (const text of ["words", null]) expect(tooBroadWords({ text })).not.toMatch(/no case|nothing/i);
  });

  // Dec 9 2026: the receipts our sample checked are in the search, and the Privacy Policy keeps those pages out of
  // search engines.
  it("lists a receipt with its form, its received month, the day it last moved, its last check and its block, and no employer", async () => {
    const r = await GET(get("programs=uscis&form=I-485&sort=moved-desc"));
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body.rows.map((x) => x.caseNumber)).toEqual(["IOE0000000002", "IOE0000000003"]);
    expect(body.rows[0]).toMatchObject({
      program: "uscis",
      form: "I-485",
      status: "Case Was Approved",
      received: "2026-03",
      movedOn: "2026-11-20",
      checkedOn: "2026-12-01",
      block: "IOE00000",
      since: "2026-11-20",
      sinceOrEarlier: false,
      employer: null,
      wageYearly: null,
    });
    expect(body.query).toBe("programs=uscis&form=I-485&sort=moved-desc");
  });

  it("shows the receipts without their last check when that day can't be read", async () => {
    failing.checkedDays = true;
    const r = await GET(get("programs=uscis&form=I-485&sort=moved-desc"));
    expect(r.status).toBe(200);
    const body = await json(r);
    expect(body.rows.map((x) => x.caseNumber)).toEqual(["IOE0000000002", "IOE0000000003"]);
    for (const row of body.rows) expect(row).not.toHaveProperty("checkedOn");
  });

  it("says a receipt the sample saw no move for has held its status since its first look, or earlier", async () => {
    const body = await json(await GET(get("numbers=IOE0000000001")));
    expect(body.rows[0]).toMatchObject({ caseNumber: "IOE0000000001", since: "2026-04-10", sinceOrEarlier: true, movedOn: null });
  });

  it("keeps every answer that reads the receipts out of search engines, and leaves DOL's lists as they were", async () => {
    for (const qs of ["programs=uscis", "center=EAC", "numbers=IOE0000000002,G-100-26045-000001", "programs=uscis&view=facets&field=form", "programs=uscis&view=series&grain=month"]) {
      const r = await GET(get(qs));
      expect(r.status, qs).toBe(200);
      expect(r.headers.get("x-robots-tag"), qs).toBe("noindex");
    }
    for (const qs of ["programs=perm", "", "programs=perm&view=facets&field=status_group"]) {
      expect((await GET(get(qs))).headers.get("x-robots-tag"), qs).toBeNull();
    }
  });

  // Dec 14 2026: the receipts' table is made empty by any run of the builder, and filled and indexed by its own runs.
  it("says the receipts are being added, in every view, and reads nothing of them, until their indexes are built", async () => {
    for (const name of RECEIPT_INDEXES) main.exec(`DROP INDEX ${name}`);
    forgetTableColumns();
    try {
      const asks = [
        "programs=uscis",
        "programs=uscis&form=I-485&sort=moved-desc",
        "center=EAC",
        "programs=perm,uscis",
        "programs=uscis&view=facets&field=form",
        "programs=uscis&view=series&grain=month",
      ];
      for (const qs of asks) {
        vi.mocked(rows).mockClear();
        const r = await GET(get(qs));
        expect(r.status, qs).toBe(503);
        expect(r.headers.get("cache-control"), qs).toBe("no-store");
        expect(((await r.json()) as { error: string }).error, qs).toMatch(/^USCIS receipts are being added to search/);
        const read = vi.mocked(rows).mock.calls.map(([sql]) => String(sql));
        expect(read.filter((sql) => /uscis_receipts/.test(sql) && !sql.startsWith("PRAGMA ")), qs).toEqual([]);
      }
      const dol = await GET(get("programs=perm&groups=approved&filed_from=2026-04"));
      expect(dol.status).toBe(200);
      expect((await json(dol)).rows.map((x) => x.caseNumber)).toEqual(["G-100-26120-000010"]);
    } finally {
      makeSortIndexes(main, "uscis_receipts");
      forgetTableColumns();
    }
    expect((await GET(get("programs=uscis"))).status).toBe(200);
  });
});
