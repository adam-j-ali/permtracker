import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { makeRecords } from "@/lib/search/__tests__/recordsFixture";

/**
 * /v1/records and the assistant's search_records: the site search's own parser and reader, over SQLite, with a made-up
 * employer withheld (the settings are read when the privacy module loads, so they're set before anything imports it).
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
db.exec(`
  CREATE TABLE perm_entity_alias (kind TEXT, slug TEXT, target TEXT);
  CREATE TABLE perm_live_recent (employer_slug TEXT);
  INSERT INTO perm_entities VALUES ('employer', 'jane-q-example', 'Jane Q Example', NULL, 9, 3, 3, 0, 300, 70000, NULL, NULL, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
`);
process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Private household employer|G-100-25001-000001|1||";
const ran: string[] = [];

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => {
  const rows = vi.fn(async (sql: string, args: unknown[] = []) => {
    ran.push(sql);
    return db.prepare(sql).all(...(args as never[]));
  });
  return { rows, one: async (sql: string, args: unknown[] = []) => (await rows(sql, args))[0] ?? null };
});

const { searchRecordList } = await import("../recordReads");
const { recordCatalogue } = await import("../recordCatalogue");
const { RECORD_SETS } = await import("@/lib/search/recordSets");
const { resetRecordCachesForTests } = await import("@/lib/db/records");

afterAll(() => {
  db.close();
  delete process.env.WITHHELD_EMPLOYERS;
});

beforeEach(() => {
  ran.length = 0;
  resetRecordCachesForTests();
});

const read = async (list: string, query: string) => {
  const r = await searchRecordList(list, new URLSearchParams(query));
  if (!r.ok) throw new Error(r.message);
  return r.data as { rows: Record<string, unknown>[]; by: string[]; perPage: number; page: number; refused: string[]; matches: number };
};

describe("the API's record lists", () => {
  it("catalogues every list the search declares, by its key", () => {
    expect(recordCatalogue().lists.map((l) => l.list)).toEqual(RECORD_SETS.map((s) => s.key));
  });

  it("reads rows with each row's page as a full address, and leaves a withheld employer out", async () => {
    const data = await read("perm-employers", "name=acme");
    expect(data.rows.map((r) => [r.name, r.url])).toContainEqual(["Acme Corp", "https://permtracker.app/perm-employers/acme-corp"]);
    expect((await read("perm-employers", "name=jane")).rows).toEqual([]);
    expect(JSON.stringify((await read("perm-employers", "per=100")).rows)).not.toMatch(/jane/i);
  });

  it("takes a filter and two groups, from arguments or from the assistant's one query string", async () => {
    const data = await read("reported-steps", "filters=step%3Di485-ead&by=step,form");
    expect(data.by).toEqual(["step", "form"]);
    expect(data.refused).toEqual([]);
  });

  it("caps a page at the site's most rows", async () => {
    const data = await read("perm-employers", "per=5000&page=99999");
    expect([data.page, data.perPage]).toEqual([1000, 100]);
  });

  it("names an unknown list, and leaves an unknown field out in words", async () => {
    expect(await searchRecordList("no-such-list", new URLSearchParams())).toMatchObject({ ok: false, status: 404, code: "not_found" });
    expect(ran).toEqual([]);
    const said = (await read("perm-employers", "colour=blue&h1b-ranks.state=CA")).refused.join(" ");
    expect(said).toContain('"colour" isn\'t a filter of');
    expect(said).toContain('"h1b-ranks.state" isn\'t a filter of');
  });

  it("lets nothing a request sends into a statement", async () => {
    const evil = "x' OR 1=1 --";
    await searchRecordList("perm-employers", new URLSearchParams({ name: evil, by: evil, sort: evil, q: evil, [evil]: evil, filters: `name=${evil}` }));
    expect(ran.length).toBeGreaterThan(0);
    for (const sql of ran) expect(sql).not.toContain("1=1");
  });
});
