import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { searchCases, type Reader } from "../engine";
import { PAGE_MAX, parseSearch, TEXT_MAX } from "../query";
import { readRecordPage, type RecordReader } from "../records";
import { LCA_ROWS, makeIndex, ROWS, type Row } from "./fixture";
import { makeRecords } from "./recordsFixture";

/**
 * The master search's edge cases, one row each, from the address a reader's box writes to the cases it lists: read the
 * way the site reads it (parseSearch, then the engine over its two databases). A new odd input goes here as a row.
 */

const ODD: Row[] = [
  { program: "perm", case_number: "G-100-26130-000021", status_group: "approved", filed_on: "2026-05-10", decided_on: "2026-10-01", employer: "Café Olé Inc", employer_slug: "cafe-ole-inc", job_title: "Pâtissier", wage_yearly: 61000, sources: "file" },
  { program: "perm", case_number: "G-100-26131-000022", status_group: "approved", filed_on: "2026-05-11", decided_on: "2026-10-02", employer: "100% Pure LLC", employer_slug: "100-pure-llc", job_title: "Chemist", wage_yearly: 71000, sources: "file" },
  { program: "perm", case_number: "G-100-26132-000023", status_group: "approved", filed_on: "2026-05-12", decided_on: "2026-10-03", employer: "O'Neil \"Red\" Co", employer_slug: "o-neil-red-co", job_title: "Clerk", wage_yearly: 51000, sources: "file" },
];
const CAFE = "G-100-26130-000021";
const PURE = "G-100-26131-000022";
const ONEIL = "G-100-26132-000023";
const EVERY = ROWS.length + ODD.length + LCA_ROWS.length;

const main = new DatabaseSync(":memory:");
const lca = new DatabaseSync(":memory:");
beforeAll(() => {
  makeIndex(main, [{ table: "case_search", rows: [...ROWS, ...ODD] }]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
  makeRecords(main);
});
afterAll(() => {
  main.close();
  lca.close();
});
const read: Reader = async (sql, args, table) =>
  (table === "lca_search" ? lca : main).prepare(sql).all(...args) as Record<string, unknown>[];
const run = async (address: Record<string, string>) => {
  const { query, refused } = parseSearch(new URLSearchParams(address));
  const got = await searchCases(query, read);
  return { found: got.rows.map((r) => r.case_number), total: got.total, page: got.page, refused: [...refused, ...got.refused] };
};

interface Edge {
  what: string;
  address: Record<string, string>;
  /** Exactly these cases, in any order; or how many. */
  finds: string[] | number;
  /** What the reader is told, when something was set aside. */
  says?: RegExp;
}

const EDGES: Edge[] = [
  { what: "nothing typed lists every case", address: {}, finds: EVERY },
  { what: "empty words are no words", address: { q: "" }, finds: EVERY },
  { what: "spaces alone are no words", address: { q: "   " }, finds: EVERY },
  { what: "one letter finds the words starting with it", address: { q: "z" }, finds: 0 },
  { what: "one letter, in any case", address: { q: "P", programs: "perm" }, finds: [CAFE, PURE] },
  { what: "an apostrophe", address: { q: "o'neil" }, finds: [ONEIL] },
  { what: "a phone's curly apostrophe", address: { q: "O\u2019Neil" }, finds: [ONEIL] },
  { what: "quotes are only letters", address: { q: 'o\'neil "red"' }, finds: [ONEIL] },
  { what: "an unclosed quote", address: { q: '"red' }, finds: [ONEIL] },
  { what: "the word search's own operators are words", address: { q: "red OR pure" }, finds: 0 },
  { what: "a statement is only words", address: { q: "'; DROP TABLE case_search; --" }, finds: 0 },
  { what: "a percent sign never widens the search", address: { q: "100%" }, finds: [PURE] },
  { what: "a percent sign alone is set aside, and says so", address: { q: "%" }, finds: EVERY, says: /%/ },
  { what: "an underscore never stands for a letter", address: { q: "p_re" }, finds: 0 },
  { what: "an underscore parts words", address: { q: "pure_llc" }, finds: [PURE] },
  { what: "accents typed", address: { q: "café olé" }, finds: [CAFE] },
  { what: "accents left out", address: { q: "cafe ole" }, finds: [CAFE] },
  { what: "an accent typed as its own mark", address: { q: "cafe\u0301" }, finds: [CAFE] },
  { what: "an accent the record doesn't have", address: { q: "chémist", programs: "perm", filed: "2026" }, finds: [PURE] },
  { what: "full-width letters", address: { q: "\uff30\uff35\uff32\uff25" }, finds: [PURE] },
  { what: "letters no case holds", address: { q: "日本" }, finds: 0 },
  { what: "very long words are cut, never an error", address: { q: "a".repeat(50_000) }, finds: 0 },
  { what: "filing days backwards", address: { filed_from: "2026-05-12", filed_to: "2026-05-10", programs: "perm" }, finds: [CAFE, PURE, ONEIL] },
  { what: "years backwards, each whole", address: { filed_from: "2026", filed_to: "2023", programs: "perm" }, finds: 9 },
  { what: "wages backwards", address: { wage_min: "75000", wage_max: "60000", programs: "perm" }, finds: [CAFE, PURE] },
  { what: "a day that doesn't exist", address: { filed_from: "2026-02-30" }, finds: EVERY, says: /2026-02-30/ },
  { what: "a wage that isn't a number", address: { wage_min: "lots" }, finds: EVERY, says: /lots/ },
  { what: "a page past the end is empty and keeps its count", address: { q: "pure", page: "9" }, finds: 0 },
  { what: "a page past the end of one program", address: { programs: "perm", page: "400" }, finds: 0 },
];

describe("the search's edge cases", () => {
  it.each(EDGES)("$what", async ({ address, finds, says }) => {
    const got = await run(address);
    if (typeof finds === "number") expect(got.found).toHaveLength(finds);
    else expect([...got.found].sort()).toEqual([...finds].sort());
    if (says) expect(got.refused.join(" ")).toMatch(says);
  });

  it("keeps the count on a page past the end, so the reader can go back", async () => {
    expect((await run({ q: "pure", page: "9" })).total).toBe(1);
    expect((await run({ programs: "perm", page: "400" })).total).toBe((await run({ programs: "perm" })).total);
  });

  it("reads a page number that isn't one as the first, and stops at the deepest", () => {
    for (const page of ["0", "-3", "abc", "", "NaN"]) expect(parseSearch(new URLSearchParams({ page })).query.page, page).toBe(1);
    expect(parseSearch(new URLSearchParams({ page: "1e99" })).query.page).toBe(PAGE_MAX);
    expect(parseSearch(new URLSearchParams({ q: "a".repeat(50_000) })).query.text).toHaveLength(TEXT_MAX);
  });
});

describe("the same edges on a list of records", () => {
  const records: RecordReader = async (sql, args) => main.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
  const names = async (address: Record<string, string>) => {
    const { query } = parseSearch(new URLSearchParams({ programs: "perm-employers", ...address }));
    const got = await readRecordPage(query.records, query.text, query.page, query.per, records, null);
    return { names: got.rows.map((r) => r.values.name), groups: got.groups };
  };
  const ALL = ["Acme Corp", "Acme Labs, Inc.", "Zenith Health", "Solo Cafe"];

  it.each([
    { what: "nothing typed", address: {}, finds: ALL },
    { what: "one letter", address: { q: "z" }, finds: ["Zenith Health"] },
    { what: "a percent sign never matches everything", address: { q: "z%" }, finds: ["Zenith Health"] },
    { what: "an underscore parts words", address: { q: "zenith_health" }, finds: ["Zenith Health"] },
    { what: "a quote", address: { q: "solo'" }, finds: ["Solo Cafe"] },
    { what: "accents typed", address: { q: "café" }, finds: ["Solo Cafe"] },
    { what: "very long words", address: { q: "z".repeat(50_000) }, finds: [] },
    { what: "a range backwards", address: { "perm-employers.total": "1000..10" }, finds: ["Acme Labs, Inc."] },
    { what: "a page past the end", address: { page: "50" }, finds: [] },
  ] as { what: string; address: Record<string, string>; finds: string[] }[])("$what", async ({ address, finds }) => {
    expect((await names(address)).names).toEqual(finds);
  });
});
