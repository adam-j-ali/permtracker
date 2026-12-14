import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { makeRecords } from "@/lib/search/__tests__/recordsFixture";

/**
 * /api/search with a list of records picked (Dec 14 2026): read through the site's own client (mocked here to SQLite,
 * over the tables their scripts write), each row linked to its page, a CSV of the view, no DOL view asked when a list
 * is picked alone, and a table not built yet said in words.
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
// The tables the page links read (src/lib/db/entityLinks.ts), empty here.
db.exec(`
  CREATE TABLE perm_entity_alias (kind TEXT, slug TEXT, target TEXT);
  CREATE TABLE perm_live_recent (employer_slug TEXT);
  CREATE TABLE employer_other_index (slug TEXT PRIMARY KEY, name TEXT);
`);
// A made-up employer withheld at its owner's request (never a real name), with a row in two lists. The settings are
// read when the privacy module loads, so they're set before the route is imported.
db.exec(`
  INSERT INTO perm_entities VALUES ('employer', 'jane-q-example', 'Jane Q Example', NULL, 9, 3, 3, 0, 300, 70000, NULL, NULL, 1);
  INSERT INTO uscis_h1b_employers VALUES (2026, 'JANE Q EXAMPLE', 'jane-q-example', '81', 'DOVER', 'DE', '19901', '0000', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  INSERT INTO firm_programs VALUES ('other-law', 'lca', 4, 4, '2025-01-02', '2025-02-03', '[{"slug":"jane-q-example","name":"Jane Q Example","n":4}]');
`);
process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001|1||";
const missing = { current: false };

vi.mock("@/lib/db/client", () => {
  const rows = vi.fn(async (sql: string, args: unknown[] = []) => {
    if (missing.current && /uscis_h1b_employers/.test(sql)) throw new Error("SQLITE_ERROR: no such table: uscis_h1b_employers");
    return db.prepare(sql).all(...(args as never[]));
  });
  return { rows, one: async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] ?? null };
});

const { GET } = await import("../route");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { resetRecordCachesForTests } = await import("@/lib/db/records");

afterAll(() => {
  db.close();
  delete process.env.WITHHELD_EMPLOYERS;
});

const get = (qs: string) => new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": "203.0.113.9" } });
type Body = { rows: { values: Record<string, unknown>; href?: string }[]; groups: number; refused: string[]; query: string };

describe("GET /api/search, a list of records", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    missing.current = false;
    resetListPagingForTests();
    resetRecordCachesForTests();
  });

  it("lists the rows, each linked to its page, a ranking only where it has one", async () => {
    const employers = (await (await GET(get("view=records&programs=perm-employers&perm-employers.name=acme"))).json()) as Body;
    expect(employers.rows.map((r) => [r.values.name, r.href])).toEqual([
      ["Acme Corp", "/perm-employers/acme-corp"],
      ["Acme Labs, Inc.", "/perm-employers/acme-labs-inc"],
    ]);
    expect(employers.query).toBe("programs=perm-employers&perm-employers.name=acme");
    const ranks = (await (await GET(get("view=records&programs=h1b-ranks&h1b-ranks.fy=2025&h1b-ranks.state=US"))).json()) as Body;
    expect(ranks.rows.map((r) => [r.values.name, r.href ?? null])).toEqual([
      ["Acme Corp", "/perm-employers/acme-corp"],
      ["Stray Co", null],
    ]);
  });

  it("opens USCIS's data on its newest year, and links a printed spelling to the page the map gives it", async () => {
    const body = (await (await GET(get("view=records&programs=h1b-approvals&h1b-approvals.employer=corporation"))).json()) as Body;
    expect(body.rows.map((r) => [r.values.employer, r.values.fy, r.href])).toEqual([["ACME CORPORATION", 2026, "/perm-employers/acme-corp"]]);
    expect(body.refused.some((s) => /this shows FY2026/.test(s))).toBe(true);
  });

  it("writes the view on screen as a file, each row with its page's address", async () => {
    const r = await GET(get("view=records&format=csv&programs=perm-employers&perm-employers.total=10.."));
    expect(r.headers.get("content-type")).toContain("text/csv");
    const lines = (await r.text()).trim().split("\n");
    expect(lines[0]).toMatch(/^Employer,PERM filings,Certified,Denied,/);
    expect(lines[0]).toMatch(/,Page$/);
    expect(lines.slice(1).map((l) => l.split(",")[0])).toEqual(["Acme Corp", '"Acme Labs']);
    expect(lines[1]).toMatch(/,https?:\/\/[^,]+\/perm-employers\/acme-corp$/);
    const counted = await GET(get("view=records&format=csv&programs=h1b-ranks&h1b-ranks.by=fy&h1b-ranks.state=US&h1b-ranks.sort=fy-desc"));
    expect((await counted.text()).trim().split("\n")).toEqual([
      expect.stringMatching(/^Fiscal year,Ranked employers,Certified H-1B LCAs \(total\),/),
      expect.stringMatching(/^FY2026,2,5300,/),
      expect.stringMatching(/^FY2025,2,4100,/),
    ]);
  });

  it("asks no DOL view when a list is picked alone, and asks for a list before reading one", async () => {
    const body = (await (await GET(get("programs=perm-employers"))).json()) as { rows: unknown[]; total: number; refused: string[] };
    expect([body.rows, body.total]).toEqual([[], 0]);
    expect(body.refused.some((s) => s.includes("view=records"))).toBe(true);
    expect((await GET(get("view=records&programs=perm"))).status).toBe(400);
  });

  it("finds nothing by a withheld employer's name, in the box, a name field or as a page, and reads nothing for it", async () => {
    const asks = [
      "view=records&programs=perm-employers&perm-employers.name=Jane Q Example",
      "view=records&programs=perm-employers&q=jane q example",
      "view=records&programs=h1b-approvals&q=JANE Q EXAMPLE",
      "view=records&programs=h1b-approvals&h1b-approvals.page=jane-q-example",
      "view=records&format=csv&programs=perm-employers&perm-employers.name=jane q example",
    ];
    const { rows } = await import("@/lib/db/client");
    for (const qs of asks) {
      vi.mocked(rows).mockClear();
      const r = await GET(get(qs));
      expect(r.status, qs).toBe(200);
      if (qs.includes("format=csv")) expect((await r.text()).trim().split("\n"), qs).toHaveLength(1);
      else expect(((await r.json()) as Body).groups, qs).toBe(0);
      // Answered before any read: the database never sees the name.
      expect(vi.mocked(rows), qs).not.toHaveBeenCalled();
    }
    // Words that match no withheld entity still read.
    expect(((await (await GET(get("view=records&programs=perm-employers&q=acme"))).json()) as Body).groups).toBe(2);
  });

  it("finds nothing, counts included, by part of a withheld name or its words in another order", async () => {
    type Counted = Body & { total: { n: number; sums: Record<string, number> } };
    const asks = [
      "view=records&programs=perm-employers&perm-employers.name=jane",
      "view=records&programs=perm-employers&q=example jane",
      "view=records&programs=perm-employers&q=q exam&perm-employers.by=total",
      "view=records&programs=h1b-approvals&h1b-approvals.employer=q example&h1b-approvals.by=state",
      "view=records&programs=h1b-approvals&q=jane",
    ];
    for (const qs of asks) {
      const body = (await (await GET(get(qs))).json()) as Counted;
      expect([body.groups, body.rows.length, body.total.n], qs).toEqual([0, 0, 0]);
    }
    const file = await GET(get("view=records&format=csv&programs=perm-employers&perm-employers.name=jane"));
    expect((await file.text()).trim().split("\n")).toHaveLength(1);
    // The same words over rows that hold no withheld entity still read: another year.
    expect(((await (await GET(get("view=records&programs=h1b-approvals&h1b-approvals.fy=2025&q=acme"))).json()) as Counted).total.n).toBe(1);
  });

  it("says in words, never as nothing, when a list's table isn't built yet", async () => {
    missing.current = true;
    const r = await GET(get("view=records&programs=h1b-approvals"));
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: string }).error).toMatch(/USCIS H-1B approvals by petitioner are being added to search/);
  });
});
