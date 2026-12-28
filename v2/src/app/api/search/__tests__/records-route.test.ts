import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { makeRecords } from "@/lib/search/__tests__/recordsFixture";
import { EMPTY_QUERY, searchToParams } from "@/lib/search/query";
import { pageRecords } from "@/lib/search/records";

/**
 * /api/search with a list of records picked (Dec 14 2026): read through the site's own client (mocked here to SQLite,
 * over the tables their scripts write), each row linked to its page, a CSV of the view, no DOL view asked when a list
 * is picked alone, and a table not built yet said in words.
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
// The tables the page links read (src/lib/db/entityLinks.ts) and the fixture doesn't hold, empty here.
db.exec(`
  CREATE TABLE perm_entity_alias (kind TEXT, slug TEXT, target_slug TEXT);
  CREATE TABLE perm_live_recent (employer_slug TEXT);
`);
// A made-up employer withheld at its owner's request (never a real name), with a row in two lists. The settings are
// read when the privacy module loads, so they're set before the route is imported.
db.exec(`
  INSERT INTO perm_entities VALUES ('employer', 'jane-q-example', 'Jane Q Example', NULL, 9, 3, 3, 0, 300, 70000, NULL, NULL, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
  INSERT INTO uscis_h1b_employers VALUES (2026, 'JANE Q EXAMPLE', 'jane-q-example', '81', 'DOVER', 'DE', '19901', '0000', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  INSERT INTO firm_programs VALUES ('other-law', 'lca', 4, 4, '2025-01-02', '2025-02-03', '[{"slug":"jane-q-example","name":"Jane Q Example","n":4}]');
  -- The withheld employer under another spelling, known by its slug, beside an employer anyone may see.
  INSERT INTO firm_programs VALUES ('mixed-law', 'lca', 3, 3, '2025-01-02', '2025-02-03', '[{"slug":"jane-q-example","name":"JANE Q. EXAMPLE, INC.","n":2},{"slug":"acme-corp","name":"Acme Corp","n":1}]');
  -- In the lottery by its slug, and on ICE's list by its name alone (ICE's lists carry no slug).
  INSERT INTO h1b_lottery_employers VALUES (2024, 'JANE Q EXAMPLE', 'jane-q-example', 5, 5, 5, 5, 0);
  INSERT INTO sevp_top_employers VALUES (2024, 'opt', 3, 'Jane Q Example', 50, 50, NULL, NULL, 'a.pdf');
  -- On the certified school list as a school, and as another school's campus.
  INSERT INTO sevp_schools VALUES ('DAL214F00000008', 'Jane Q Example', 'North', 1, 0, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0);
  INSERT INTO sevp_schools VALUES ('DAL214F00000009', 'Other College', 'JANE Q EXAMPLE', 1, 0, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0);
  -- A printed variant of it, on the school list in either column.
  INSERT INTO sevp_schools VALUES ('DAL214F00000010', 'Jane Q. Example, INC', 'South', 1, 0, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0);
  INSERT INTO sevp_schools VALUES ('DAL214F00000011', 'Third College', 'JANE Q. EXAMPLE, INC.', 1, 0, 'Allen', 'TX', '2026-12-16', '2026-12-16', 0);
  -- A WARN notice under its slug, and one a state printed under the name alone.
  INSERT INTO warn_notices VALUES ('wj1', 'DE', '2026-12-01', NULL, 'Jane Q Example', 'Layoff', 4, 'Kent', NULL, 'jane-q-example', 'u', 0, NULL);
  INSERT INTO warn_notices VALUES ('wj2', 'DE', '2026-12-02', NULL, 'JANE Q EXAMPLE', 'Layoff', 2, 'Kent', NULL, NULL, 'u', 0, NULL);
`);
// The school variants as `withhold.py refresh` adds them (lib_withheld.widened).
process.env.WITHHELD_EMPLOYERS =
  "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001|1||Jane Q. Example, INC^JANE Q. EXAMPLE, INC.";
const missing = { current: false, column: null as string | null };

vi.mock("@/lib/db/client", () => {
  const rows = vi.fn(async (sql: string, args: unknown[] = []) => {
    if (missing.current && /uscis_h1b_employers/.test(sql)) throw new Error("SQLITE_ERROR: no such table: uscis_h1b_employers");
    if (missing.column && /cap_exempt_employers/.test(sql)) throw new Error(`SQLITE_ERROR: no such column: ${missing.column}`);
    return db.prepare(sql).all(...(args as never[]));
  });
  return { rows, one: async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] ?? null };
});

const { GET } = await import("../route");
const { clearSearchAnswers } = await import("@/lib/search/answerCache");
const { resetListPagingForTests } = await import("@/lib/net/deepPaging");
const { resetRecordCachesForTests } = await import("@/lib/db/records");

afterAll(() => {
  db.close();
  delete process.env.WITHHELD_EMPLOYERS;
});

const get = (qs: string) => new Request(`https://permtracker.app/api/search?${qs}`, { headers: { "x-real-ip": "203.0.113.9" } });
/** The made-up withheld name as a statement would look for it. */
const SOUGHT = /%(jane|example)/;
type Body = { rows: { values: Record<string, unknown>; href?: string }[]; groups: number; refused: string[]; query: string };

describe("GET /api/search, a list of records", () => {
  beforeEach(() => {
    vi.stubEnv("SEARCH_API", "on");
    missing.current = false;
    missing.column = null;
    resetListPagingForTests();
    clearSearchAnswers();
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
      expect.stringMatching(/^Fiscal year,Rankings,Certified H-1B LCAs \(total\),/),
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

  it("finds nothing by a withheld employer's name, in the box, a name field or as a page, and never asks the database for it", async () => {
    const asks = [
      "view=records&programs=perm-employers&perm-employers.name=Jane Q Example",
      "view=records&programs=perm-employers&q=jane q example",
      "view=records&programs=h1b-approvals&q=JANE Q EXAMPLE",
      "view=records&programs=h1b-approvals&h1b-approvals.page=jane-q-example",
      "view=records&format=csv&programs=perm-employers&perm-employers.name=jane q example",
    ];
    const { rows } = await import("@/lib/db/client");
    // The first search of a run reads which indexes are built (PRAGMA index_list, held ten minutes), a read that
    // carries no name; an ordinary search fills it first, so the check below is about the data whatever the order.
    await GET(get("view=records&programs=perm-employers&q=acme"));
    for (const qs of asks) {
      vi.mocked(rows).mockClear();
      const r = await GET(get(qs));
      expect(r.status, qs).toBe(200);
      if (qs.includes("format=csv")) expect((await r.text()).trim().split("\n"), qs).toHaveLength(1);
      else expect(((await r.json()) as Body).groups, qs).toBe(0);
      // Read as a name nobody has: what was typed is never looked for (the exclusions carry the server's own list).
      expect(JSON.stringify(vi.mocked(rows).mock.calls).toLowerCase(), qs).not.toMatch(SOUGHT);
    }
    // Words that match no withheld entity still read.
    expect(((await (await GET(get("view=records&programs=perm-employers&q=acme"))).json()) as Body).groups).toBe(2);
  });

  it("leaves a withheld entity out of every count, so a part of its name or its words reordered say nothing of it", async () => {
    type Counted = Body & { total: { n: number; sums: Record<string, number> } };
    const read = async (qs: string) => (await (await GET(get(qs))).json()) as Counted;
    // "a" is in every employer's name, the withheld one's too: the answer is the four others', as if it weren't there.
    const others = { n: 4, sums: { total: 1250, certified: 1139, denied: 26, recent_12m: 312 } };
    for (const qs of ["perm-employers.name=a", "q=a"].map((s) => `view=records&programs=perm-employers&${s}`)) {
      const body = await read(qs);
      // The four totals named; the 12-month wait counts added Dec 14 2026 sum too, the withheld row's left out alike.
      expect([body.groups, body.total.n], qs).toEqual([4, others.n]);
      expect(body.total.sums, qs).toMatchObject(others.sums);
      expect(body.rows.map((r) => r.values.name), qs).not.toContain("Jane Q Example");
    }
    // Counted by band, the withheld one's 3 filings sit in no band.
    const bands = await read("view=records&programs=perm-employers&q=a&perm-employers.by=total");
    expect(bands.rows.map((r) => [r.values.total, r.values.n])).toEqual([
      [1, 1],
      [2, 1],
      [10, 1],
      [1000, 1],
    ]);
    // Words that match only the withheld one, whole or in part, in any order: nothing, as for any name nobody has.
    for (const qs of ["perm-employers.name=jane", "q=example jane", "q=q exam"].map((s) => `view=records&programs=perm-employers&${s}`)) {
      expect((await read(qs)).total, qs).toEqual({ n: 0, sums: { total: 0, certified: 0, denied: 0, recent_12m: 0, perm_12m_n: 0, pwd_12m_n: 0 } });
    }
    // USCIS's rows, whatever spelling USCIS printed: the newest year's four others, 50 approvals.
    const hub = await read("view=records&programs=h1b-approvals&q=e");
    expect([hub.groups, hub.total.n, hub.total.sums.approvals]).toEqual([4, 4, 50]);
    const byState = await read("view=records&programs=h1b-approvals&h1b-approvals.employer=e&h1b-approvals.by=state");
    expect(byState.rows.map((r) => r.values.state)).not.toContain("DE");
    const file = await GET(get("view=records&format=csv&programs=perm-employers&perm-employers.name=a"));
    const lines = (await file.text()).trim().split("\n");
    expect(lines).toHaveLength(5);
    expect(lines.join("\n")).not.toMatch(/jane/i);
  });

  it("matches a firm's employers one by one, never a withheld one under any spelling or by its slug", async () => {
    const programs = async (words: string) =>
      ((await (await GET(get(`view=records&programs=firm-programs&firm-programs.employers=${words}`))).json()) as Body).rows.map(
        (r) => r.values.page_slug,
      );
    expect(await programs("jane")).toEqual([]);
    expect(await programs("example inc")).toEqual([]);
    // A firm that filed for the withheld employer and another is found by the other.
    expect(await programs("acme")).toEqual(["acme-law", "mixed-law"]);
    expect(await programs("zenith")).toEqual(["acme-law"]);
  });

  it("opens employers with no PERM page on the letter A, each row linked to its own page", async () => {
    const body = (await (await GET(get("view=records&programs=other-employers"))).json()) as Body;
    expect(body.rows.map((r) => [r.values.name, r.href])).toEqual([
      ["Alpine Farms", "/perm-employers/alpine-farms"],
      ["Apex Data Inc", "/perm-employers/apex-data-inc"],
      ["Azure Ski Resort", "/perm-employers/azure-ski-resort"],
    ]);
    expect(body.refused.some((s) => /this shows A/.test(s))).toBe(true);
  });

  it("reads nothing of employers with no PERM page until the index their reads need exists, and says they're being added", async () => {
    db.exec("DROP INDEX employer_other_index_by_slug");
    try {
      const { rows } = await import("@/lib/db/client");
      vi.mocked(rows).mockClear();
      const r = await GET(get("view=records&programs=other-employers"));
      expect(r.status).toBe(503);
      expect(((await r.json()) as { error: string }).error).toMatch(/"Employers with H-1B, wage request or seasonal filings only" is being added to search/);
      // The schema alone was read, never the table.
      expect(vi.mocked(rows).mock.calls.map(([sql]) => sql).filter((sql) => /employer_other_index/.test(sql))).toEqual([]);
    } finally {
      db.exec("CREATE INDEX employer_other_index_by_slug ON employer_other_index (slug, name, cases, lca, pwd, h2a, h2b, cw1, perm, first_filed)");
    }
  });

  it("links ICE's listed employers to the lists' page, and leaves a withheld name out of the lottery and ICE's lists alike", async () => {
    const opt = (await (await GET(get("view=records&programs=opt-employers&opt-employers.year=2024&opt-employers.list=opt"))).json()) as Body;
    expect(opt.rows.map((r) => [r.values.employer, r.href])).toEqual([
      ["Amazon", "/opt-employers"],
      ["Acme", "/opt-employers"],
    ]);
    const lottery = (await (await GET(get("view=records&programs=h1b-lottery&h1b-lottery.fy=2024&q=e"))).json()) as Body & {
      total: { n: number; sums: Record<string, number> };
    };
    expect(lottery.rows.map((r) => r.values.employer)).toEqual(["ACME CORP", "ACME CORPORATION", "ZENITH HEALTH"]);
    expect(lottery.total.sums.registrations).toBe(1048);
    expect(lottery.rows[0]!.href).toBe("/perm-employers/acme-corp");
    const { rows } = await import("@/lib/db/client");
    vi.mocked(rows).mockClear();
    expect(((await (await GET(get("view=records&programs=opt-employers&q=jane q example"))).json()) as Body).groups).toBe(0);
    expect(JSON.stringify(vi.mocked(rows).mock.calls).toLowerCase()).not.toMatch(SOUGHT);
  });

  it("leaves a withheld school out of the certified schools, by its school or its campus, rows and count alike", async () => {
    type Counted = Body & { total: { n: number } };
    const all = (await (await GET(get("view=records&programs=sevp-schools&sevp-schools.state=TX"))).json()) as Counted;
    expect(all.rows.map((r) => r.values.campus)).toEqual(["Main", "Annex"]);
    expect(all.total.n).toBe(2);
    for (const ask of ["sevp-schools.school=jane q example", "sevp-schools.campus=jane q example"]) {
      const none = (await (await GET(get(`view=records&programs=sevp-schools&${ask}`))).json()) as Counted;
      expect([none.rows.length, none.total.n, none.groups], ask).toEqual([0, 0, 0]);
    }
    const bySchool = (await (await GET(get("view=records&programs=sevp-schools&sevp-schools.by=school"))).json()) as Counted;
    expect(bySchool.total.n).toBe(2);
    expect(JSON.stringify(bySchool)).not.toMatch(/jane q|Other College|Third College/i);
    const csv = await (await GET(get("view=records&format=csv&programs=sevp-schools&sevp-schools.state=TX"))).text();
    expect(csv.trim().split("\n")).toHaveLength(3);
    expect(csv).not.toMatch(/jane q|Other College|Third College/i);
  });

  it("drops a school's printed variant the lists don't hold yet, in either column, and in no other table", async () => {
    const { makeMasker, parseWithheldEnv } = await import("@convex/lib/withheldNames");
    const masker = makeMasker(parseWithheldEnv({ WITHHELD_EMPLOYERS: "jane-q-example|Jane Q Example|Private household employer||1||" }));
    const rows = [
      { school: "Jane Q. Example, INC", campus: "South" },
      { school: "Third College", campus: "JANE Q. EXAMPLE, INC." },
      { school: "Fourth College", campus: "Jane Q Example - North Campus" },
      { school: "Acme College", campus: "Main" },
    ];
    const read = (table: string) => masker.maskIndexed(rows, masker.prepare(`SELECT school, campus FROM ${table}`).ctx, { drop: true }).rows;
    expect(read("sevp_schools")).toEqual([rows[3]]);
    expect(read("another_table")).toHaveLength(4);
    // Read without drop, the longer name is shown with the withheld part replaced.
    const shown = masker.mask([rows[2]!], masker.prepare("SELECT school, campus FROM sevp_schools").ctx);
    expect(shown).toEqual([{ school: "Fourth College", campus: "Private household employer 1 - North Campus" }]);
  });

  it("links each bulletin cutoff to its month's page, a family chart's to the family page", async () => {
    const eb = (await (await GET(get("view=records&programs=bulletin-cutoffs&bulletin-cutoffs.chart=final&bulletin-cutoffs.family=employment"))).json()) as Body;
    expect(eb.rows.map((r) => r.href)).toEqual([...Array(3).fill("/visa-bulletin/2026-12"), ...Array(3).fill("/visa-bulletin/2026-11")]);
    const family = (await (await GET(get("view=records&programs=bulletin-cutoffs&bulletin-cutoffs.family=family"))).json()) as Body;
    expect(family.rows.map((r) => r.href)).toEqual(["/visa-bulletin/family", "/visa-bulletin/family"]);
    // Counted, a row is no single cutoff and links nowhere.
    const counted = (await (await GET(get("view=records&programs=bulletin-cutoffs&bulletin-cutoffs.by=category"))).json()) as Body;
    expect(counted.rows.every((r) => r.href === undefined)).toBe(true);
  });

  it("opens USCIS's figures on their newest posting, quarter or report, each row linked to the page that holds it", async () => {
    const hrefs = async (qs: string) => ((await (await GET(get(`view=records&${qs}`))).json()) as Body).rows.map((r) => r.href ?? null);
    expect(await hrefs("programs=uscis-posted-times")).toEqual([
      "/uscis-processing-times/i-485",
      "/uscis-processing-times/i-485",
      "/uscis-processing-times/i-765",
    ]);
    expect(await hrefs("programs=uscis-i485-offices")).toEqual(["/i485-by-field-office/montgomery-alabama", "/i485-by-field-office/anchorage-alaska"]);
    expect(await hrefs("programs=uscis-n400-offices")).toEqual(["/i485-by-field-office/phoenix-arizona", "/i485-by-field-office/tucson-arizona"]);
    expect(await hrefs("programs=uscis-eb-awaiting")).toEqual(Array(3).fill("/i140-awaiting-visa"));
    expect(await hrefs("programs=uscis-i130-offices")).toEqual(["/i485-by-field-office/houston-texas", "/i485-by-field-office/dallas-texas"]);
    expect(await hrefs("programs=uscis-family-awaiting")).toEqual(Array(2).fill("/visa-bulletin/family#waiting"));
    expect(await hrefs("programs=uscis-i129-rfe&uscis-i129-rfe.visa=tn")).toEqual(["/uscis-rfe-rates"]);
    // A month picked by its address: September's one N-400 row, linked to the N-400's page.
    expect(await hrefs("programs=uscis-monthly-forms&uscis-monthly-forms.month=2026-09")).toEqual(["/uscis-processing-times/n-400"]);
    const opened = (await (await GET(get("view=records&programs=uscis-i140-class-country"))).json()) as Body;
    expect(opened.refused.some((s) => /open on the newest report, Dec 31, 2025/.test(s))).toBe(true);
  });

  it("leaves a withheld employer out of the compliance lists by slug and name, and links every other row to its page", async () => {
    type Counted = Body & { total: { n: number } };
    const warn = (await (await GET(get("view=records&programs=warn-notices&warn-notices.state=DE,CA,MI"))).json()) as Counted;
    expect(warn.rows.map((r) => [r.values.company, r.href ?? null])).toEqual([
      ["Corner Diner", null],
      ["Acme Corp (Main Campus)", "/perm-employers/acme-corp"],
      ["Acme Corp", "/perm-employers/acme-corp"],
    ]);
    expect(warn.total.n).toBe(3);
    const hrefs = async (qs: string) => ((await (await GET(get(`view=records&${qs}`))).json()) as Body).rows.map((r) => r.href ?? null);
    expect(await hrefs("programs=visa-waits")).toEqual(Array(3).fill("/visa-wait-times"));
    expect(await hrefs("programs=wage-levels&wage-levels.collection=alc")).toEqual(["/tools/wage-levels", "/tools/wage-levels"]);
    // A spelling the map gives a page links there; one with none links nowhere.
    expect(await hrefs("programs=willful-lcas")).toEqual(["/perm-employers/acme-corp", "/perm-employers/zenith-health", null]);
  });

  it("says in words, never as nothing, when a list's table isn't built yet", async () => {
    missing.current = true;
    const r = await GET(get("view=records&programs=h1b-approvals"));
    expect(r.status).toBe(503);
    expect(((await r.json()) as { error: string }).error).toMatch(/"USCIS H-1B approvals by petitioner" is being added to search/);
  });

  it("says a list is being added while its loader hasn't added a column it reads, and fails on any other", async () => {
    missing.column = "name";
    const added = await GET(get("view=records&programs=cap-exempt"));
    expect(added.status).toBe(503);
    expect(((await added.json()) as { error: string }).error).toMatch(/"Employers likely exempt from the H-1B cap" is being added to search/);
    missing.column = "kind";
    resetRecordCachesForTests();
    const fault = await GET(get("view=records&programs=cap-exempt"));
    expect(fault.status).toBe(503);
    expect(((await fault.json()) as { error: string }).error).toMatch(/^Employers likely exempt from the H-1B cap couldn't be read just now/);
  });

  it("names only the lists holding a page, each with its count, and none for a withheld name", async () => {
    const lists = async (qs: string) => {
      const res = await GET(get(`view=record-lists&${qs}`));
      return { status: res.status, lists: ((await res.json()) as { lists?: { key: string; n: number | null }[] }).lists };
    };
    const held = (await lists("family=employer&slug=acme-corp")).lists!;
    expect(held.length).toBeGreaterThan(0);
    for (const l of held) {
      expect(l.n, l.key).toBeGreaterThan(0);
      const { searchParams } = new URL(`https://x.test/?${searchToParams({ ...EMPTY_QUERY, records: pageRecords(l.key, "acme-corp") })}`);
      const rows = (await (await GET(get(`view=records&${searchParams}`))).json()) as { total: { n: number } };
      expect(rows.total.n, l.key).toBe(l.n);
    }
    expect((await lists("family=employer&slug=nobody-here")).lists).toEqual([]);
    expect((await lists("family=employer&slug=jane-q-example")).lists).toEqual([]);
    for (const wrong of ["family=court&slug=acme-corp", "family=employer", "family=employer&slug=a%27%20OR%201"]) expect((await lists(wrong)).status, wrong).toBe(400);
  });

  it("offers a list it couldn't read without a count, never as empty", async () => {
    missing.column = "zip";
    const res = await GET(get("view=record-lists&family=employer&slug=acme-corp"));
    const { lists } = (await res.json()) as { lists: { key: string; n: number | null }[] };
    missing.column = null;
    expect(lists.some((l) => l.key === "cap-exempt" && l.n === null)).toBe(true);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

describe("a removed name and a name nobody has", () => {
  beforeEach(() => {
    resetListPagingForTests();
    resetRecordCachesForTests();
    clearSearchAnswers();
  });

  // The address echoes the words asked, so it's the one part left out.
  const answer = async (view: string, typed: string) => {
    const res = await GET(get(`programs=warn-notices&q=${encodeURIComponent(typed)}${view}`) as never);
    const body = (await res.json()) as Record<string, unknown>;
    delete body.query;
    return { status: res.status, body };
  };

  it.each([
    ["bars by month", "&view=record-series&grain=month"],
    ["bars by day", "&view=record-series&grain=day"],
    ["a comparison", "&view=record-compare&preset=last-year&grain=month"],
    ["a comparison to date", "&view=record-compare&preset=fy-to-date&grain=month"],
    ["the list", "&view=records"],
  ])("answer alike for %s", async (_, view) => {
    expect(await answer(view, "Jane Q Example")).toEqual(await answer(view, "Nobody R Nobody"));
  });
});
