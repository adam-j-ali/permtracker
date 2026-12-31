import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";

import { RECORD_SETS } from "@/lib/search/recordSets";
import { parseSearch, searchToParams, EMPTY_QUERY } from "@/lib/search/query";
import { fieldOf, groupable, groupAsk, readRecordPage, sourceOf, type RecordAsk, type RecordReader, type RecordSet } from "@/lib/search/records";
import { makeRecords } from "./recordsFixture";

// The listed timelines' set is tested as it will be once the policy names the search.
vi.mock("@convex/lib/listedSearchText", () => ({ LISTED_SEARCH_OPEN: true }));

/**
 * A counts view's row opens exactly the rows it counted: every set and every field it groups by, through the address
 * the link writes and the parser that reads it back.
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
// Values a part-word filter would widen, and the ones an address could garble: a name inside a longer one, a quote,
// a comma, doubled spaces, other capitals, a hyphen, an empty value and a missing one.
db.exec(`
  INSERT INTO uscis_h1b_employers
    (fy, employer, employer_slug, naics_sector, city, state, zip, tax_id4, new_appr, new_den, cont_appr, cont_den,
     same_appr, same_den, conc_appr, conc_den, chg_appr, chg_den, amend_appr, amend_den) VALUES
    (2026, 'SPRING CO', NULL, '54', 'SPRINGFIELD', 'WA', '1', '1', 1,0,0,0,0,0,0,0,0,0,0,0),
    (2026, 'SPRING CO', NULL, '54', 'Springfield', 'WA', '2', '1', 1,0,0,0,0,0,0,0,0,0,0,0),
    (2026, 'SPRING CO', NULL, '54', 'SPRINGFIELD  GARDENS', 'NY', '3', '1', 1,0,0,0,0,0,0,0,0,0,0,0),
    (2026, 'THE "BEST" CO, INC', NULL, '54', '', '', '4', '1', 1,0,0,0,0,0,0,0,0,0,0,0);
`);
afterAll(() => db.close());

const read: RecordReader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];

/** The bound's value a read opens on, as the server reads it. */
async function newestOf(set: RecordSet): Promise<number | string | null> {
  if (!set.bound) return null;
  if (set.bound.open !== undefined) return set.bound.open;
  const col = fieldOf(set, set.bound.field)!.sql.replace(/^\+/, "");
  const [got] = await read(`SELECT MAX(${col}) AS v FROM ${sourceOf(set)}`, []);
  return (got?.v as number | string | null) ?? null;
}

const rowsOf = async (ask: RecordAsk, per = 1000) => readRecordPage(ask, null, 1, per, read, await newestOf(RECORD_SETS.find((s) => s.key === ask.set)!));

/** The link's address, read back as the page reads it. */
function throughAddress(records: RecordAsk): RecordAsk {
  const parsed = parseSearch(searchToParams({ ...EMPTY_QUERY, records }));
  expect(parsed.refused).toEqual([]);
  return parsed.query.records;
}

/** Every row of a counts view, opened: the ones whose list differs from their count, and how many couldn't be opened. */
async function opened(ask: RecordAsk) {
  const set = RECORD_SETS.find((s) => s.key === ask.set)!;
  const grouped = await rowsOf(ask);
  const wrong: unknown[] = [];
  const plain: unknown[] = [];
  for (const row of grouped.rows) {
    const to = groupAsk(set, ask, grouped.opened, row.values);
    const said = Object.fromEntries(ask.group.map((k) => [k, row.values[k]]));
    if (!to) plain.push(said);
    else {
      const list = await rowsOf(throughAddress(to));
      if (list.total.n !== row.values.n) wrong.push({ ...said, counted: row.values.n, listed: list.total.n, filters: to.filters });
    }
  }
  return { rows: grouped.rows.length, wrong, plain };
}

const CASES = RECORD_SETS.flatMap((set) => set.fields.filter(groupable).map((f) => [set.key, f.key] as const));

describe("a counts view's row", () => {
  it.each(CASES)("%s grouped by %s opens the rows it counted", async (key, field) => {
    const got = await opened({ set: key, group: [field], filters: {}, sort: null });
    expect(got.rows).toBeGreaterThan(0);
    expect(got.wrong).toEqual([]);
    expect(got.plain).toEqual([]);
  });

  it("opens them across several groups and beside a range, a text and a choice already picked", async () => {
    const asks: RecordAsk[] = [
      { set: "h1b-approvals", group: ["city", "state", "fy"], filters: {}, sort: null },
      { set: "h1b-approvals", group: ["city"], filters: { city: ["spring", "seattle"], fy: ["2026", "2025"] }, sort: null },
      { set: "h1b-approvals", group: ["employer", "approvals"], filters: { approvals: ["1..12"] }, sort: null },
      { set: "perm-employers", group: ["total"], filters: { total: ["5..1100"] }, sort: null },
      { set: "perm-employers", group: ["median_annual_wage", "median_days"], filters: { median_days: ["..250"] }, sort: null },
    ];
    for (const ask of asks) {
      const got = await opened(ask);
      expect(got.rows).toBeGreaterThan(0);
      expect({ ask, wrong: got.wrong, plain: got.plain }).toEqual({ ask, wrong: [], plain: [] });
    }
  });

  it("keeps a whole value apart from a longer one that holds its words", async () => {
    const city = async (v: string) => (await rowsOf({ set: "h1b-approvals", group: [], filters: { city: [v] }, sort: null })).total.n;
    expect(await city("springfield")).toBe(3);
    expect(await city('"springfield"')).toBe(2);
    expect(await city('"SPRINGFIELD GARDENS"')).toBe(1);
  });

  it("leaves a withheld name out of the groups and of what a group opens", async () => {
    const hidden = { employer: { slugs: [], names: ["spring co"] } };
    const ask: RecordAsk = { set: "h1b-approvals", group: ["employer"], filters: {}, sort: null };
    const newest = await newestOf(RECORD_SETS.find((s) => s.key === ask.set)!);
    const grouped = await readRecordPage(ask, null, 1, 100, read, newest, hidden);
    expect(grouped.rows.map((r) => r.values.employer)).not.toContain("SPRING CO");
    const opening = { set: ask.set, group: [], filters: { employer: ['"SPRING CO"'] }, sort: null };
    expect((await readRecordPage(opening, null, 1, 100, read, newest, hidden)).total.n).toBe(0);
  });
});
