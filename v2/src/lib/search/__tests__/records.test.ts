import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";

import {
  bandWords,
  EMPTY_RECORDS,
  fieldOf,
  planRecords,
  readRecordAsk,
  readRecordPage,
  readRecordValue,
  recordSet,
  type RecordAsk,
  type RecordReader,
} from "@/lib/search/records";
import { parseSearch, searchToParams } from "@/lib/search/query";
import { makeRecords } from "./recordsFixture";

/**
 * The record lists as the master search reads them: each kind of filter alone and together, the box's words, groups
 * and bands, any order both ways, the big table read a few years at a time, and that nothing a request sends is ever
 * written into a statement. Every figure below is worked out by hand from the rows in recordsFixture.ts.
 */

const db = new DatabaseSync(":memory:");
makeRecords(db);
afterAll(() => db.close());

const read: RecordReader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
const ask = (set: string, over: Partial<RecordAsk> = {}): RecordAsk => ({ ...EMPTY_RECORDS, set, ...over });
const page = (a: RecordAsk, text: string | null = null, newest: number | null = null, p = 1, per = 25) => readRecordPage(a, text, p, per, read, newest);
const names = (got: Awaited<ReturnType<typeof page>>, key = "name") => got.rows.map((r) => r.values[key]);

describe("PERM employers as rows", () => {
  it("list every employer in its own order, with the totals over all of them", async () => {
    const got = await page(ask("perm-employers"));
    expect(names(got)).toEqual(["Acme Corp", "Acme Labs, Inc.", "Zenith Health", "Solo Cafe"]);
    expect(got.groups).toBe(4);
    // The law firm in the same table is never an employer row.
    expect(got.total).toEqual({ n: 4, sums: { total: 1250, certified: 1139, denied: 26, recent_12m: 312 } });
    expect(got.rows[0]!.values.slug).toBe("acme-corp");
  });

  it("find by any part of the words, a number's range, a page, alone or together", async () => {
    expect(names(await page(ask("perm-employers", { filters: { name: ["acme"] } })))).toEqual(["Acme Corp", "Acme Labs, Inc."]);
    expect(names(await page(ask("perm-employers", { filters: { name: ["lab acm"] } })))).toEqual(["Acme Labs, Inc."]);
    // Two values of one field: either.
    expect(names(await page(ask("perm-employers", { filters: { name: ["zenith", "solo"] } })))).toEqual(["Zenith Health", "Solo Cafe"]);
    expect(names(await page(ask("perm-employers", { filters: { total: ["10..1000"] } })))).toEqual(["Acme Labs, Inc."]);
    expect(names(await page(ask("perm-employers", { filters: { total: ["100.."] } })))).toEqual(["Acme Corp"]);
    expect(names(await page(ask("perm-employers", { filters: { total: ["..9"], median_days: ["200..300"] } })))).toEqual(["Solo Cafe"]);
    expect(names(await page(ask("perm-employers", { filters: { page: ["zenith-health"] } })))).toEqual(["Zenith Health"]);
    // The box's words look in the name.
    expect(names(await page(ask("perm-employers"), "acme"))).toEqual(["Acme Corp", "Acme Labs, Inc."]);
  });

  it("sort by any column both ways, an empty value last either way", async () => {
    const up = await page(ask("perm-employers", { sort: { key: "median_days", dir: "asc" } }));
    const down = await page(ask("perm-employers", { sort: { key: "median_days", dir: "desc" } }));
    expect(names(up)).toEqual(["Solo Cafe", "Acme Labs, Inc.", "Acme Corp", "Zenith Health"]);
    expect(names(down)).toEqual(["Acme Corp", "Acme Labs, Inc.", "Solo Cafe", "Zenith Health"]);
    expect(names(await page(ask("perm-employers", { sort: { key: "name", dir: "asc" } })))).toEqual(["Acme Corp", "Acme Labs, Inc.", "Solo Cafe", "Zenith Health"]);
  });

  it("count by a number's bands, each band in words", async () => {
    const got = await page(ask("perm-employers", { group: ["total"] }));
    expect(got.rows.map((r) => [r.values.total, r.values.n])).toEqual([
      [1, 1],
      [2, 1],
      [10, 1],
      [1000, 1],
    ]);
    const total = fieldOf(recordSet("perm-employers")!, "total")!;
    expect(got.rows.map((r) => bandWords(total, r.values.total as number))).toEqual(["1", "2 to 9", "10 to 99", "1,000 or more"]);
    const wages = await page(ask("perm-employers", { group: ["median_annual_wage"] }));
    expect(wages.rows.map((r) => [r.values.median_annual_wage, r.values.n, r.values.sum_total])).toEqual([
      [50_000, 2, 49],
      [null, 1, 1],
      [150_000, 1, 1200],
    ]);
    expect(wages.groups).toBe(3);
  });
});

describe("the H-1B employer rankings", () => {
  it("filter by year and place, sort by any count, and group by year", async () => {
    const us = await page(ask("h1b-ranks", { filters: { state: ["US"] } }));
    expect(us.rows.map((r) => [r.values.fy, r.values.name])).toEqual([
      [2026, "Acme Corp"],
      [2025, "Acme Corp"],
      [2026, "Acme Labs, Inc."],
      [2025, "Stray Co"],
    ]);
    expect(us.rows[3]!.values.linked).toBe(0);
    expect((await page(ask("h1b-ranks", { filters: { state: ["US"], fy: ["2026"] } }))).groups).toBe(2);
    expect(names(await page(ask("h1b-ranks", { filters: { dependent: ["1"] } })))).toEqual(["Acme Labs, Inc."]);
    const byYear = await page(ask("h1b-ranks", { filters: { state: ["US"] }, group: ["fy"], sort: { key: "fy", dir: "desc" } }));
    expect(byYear.rows.map((r) => [r.values.fy, r.values.n, r.values.sum_lcas])).toEqual([
      [2026, 2, 5300],
      [2025, 2, 4100],
    ]);
  });
});

describe("USCIS's H-1B employer data, a few years at a time", () => {
  it("opens on the newest year and says so", async () => {
    const got = await page(ask("h1b-approvals"), null, 2026);
    expect(got.rows.map((r) => [r.values.employer, r.values.city, r.values.approvals, r.values.denials])).toEqual([
      ["ACME CORP", "SEATTLE", 35, 2],
      ["ACME CORP", "AUSTIN", 10, 0],
      ["ZENITH HEALTH", "BOSTON", 3, 2],
      ["ACME CORPORATION", "SEATTLE", 2, 0],
    ]);
    expect(got.refused.join(" ")).toMatch(/up to 3 fiscal years at a time, so this shows FY2026/);
    // The newest year unknown: nothing is read, never a scan of every year.
    expect((await page(ask("h1b-approvals"), null, null)).groups).toBe(0);
  });

  it("reads the years picked, three at most", async () => {
    const two = await page(ask("h1b-approvals", { filters: { fy: ["2025", "2024"] } }), null, 2026);
    expect(two.rows.map((r) => [r.values.fy, r.values.approvals])).toEqual([
      [2025, 27],
      [2024, 18],
    ]);
    const four = await page(ask("h1b-approvals", { filters: { fy: ["2026", "2025", "2024", "2022"] } }), null, 2026);
    expect(four.total.n).toBe(6);
    expect(four.refused.join(" ")).toMatch(/the first 3 picked are shown/);
  });

  it("an employer page reads every year of each spelling it holds, through its index", async () => {
    const got = await page(ask("h1b-approvals", { filters: { page: ["acme-corp"] }, group: ["fy"], sort: { key: "fy", dir: "desc" } }), null, 2026);
    expect(got.rows.map((r) => [r.values.fy, r.values.n, r.values.sum_approvals])).toEqual([
      [2026, 3, 47],
      [2025, 1, 27],
      [2024, 1, 18],
    ]);
    expect(got.refused).toEqual([]);
  });

  it("group by a name over its addresses, and find by industry, city or the box's words", async () => {
    const byName = await page(ask("h1b-approvals", { group: ["employer"] }), null, 2026);
    expect(byName.rows.map((r) => [r.values.employer, r.values.n, r.values.sum_approvals])).toEqual([
      ["ACME CORP", 2, 45],
      ["ACME CORPORATION", 1, 2],
      ["ZENITH HEALTH", 1, 3],
    ]);
    expect((await page(ask("h1b-approvals", { filters: { naics_sector: ["62"] } }), null, 2026)).groups).toBe(1);
    expect((await page(ask("h1b-approvals", { filters: { city: ["seat"] } }), null, 2026)).groups).toBe(2);
    expect((await page(ask("h1b-approvals"), "corp", 2026)).groups).toBe(3);
  });
});

describe("law firms as rows", () => {
  it("lists the PERM law firms apart from the employers, by state", async () => {
    const got = await page(ask("perm-firms", { filters: { state: ["CA"] } }));
    expect(got.rows.map((r) => [r.values.name, r.values.state, r.values.total])).toEqual([["Acme Law LLP", "CA", 500]]);
    expect((await page(ask("perm-firms", { group: ["state"] }))).rows.map((r) => [r.values.state, r.values.n])).toEqual([["CA", 1]]);
  });

  it("ranks by program, year and place", async () => {
    const got = await page(ask("firm-ranks", { filters: { state: ["US"], program: ["perm"] } }));
    expect(got.rows.map((r) => [r.values.fy, r.values.filings, r.values.prev_rank])).toEqual([
      [2026, 900, 2],
      [2025, 800, null],
    ]);
  });

  it("names each firm from its page, and finds by a date's range and the employers it filed for", async () => {
    const all = await page(ask("firm-programs", { sort: { key: "last_decided", dir: "desc" } }));
    expect(all.rows.map((r) => [r.values.name, r.values.program, r.values.certified])).toEqual([
      ["Acme Law LLP", "pwd", null],
      ["Acme Law LLP", "lca", 4900],
      ["Acme Law LLP", "seasonal", 10],
    ]);
    // The employers' list is found by, never shown.
    expect(all.rows[0]!.values).not.toHaveProperty("employers");
    const programs = async (filters: RecordAsk["filters"]) => (await page(ask("firm-programs", { filters }))).rows.map((r) => r.values.program);
    expect(await programs({ last_decided: ["2026-01-01..2026-12-31"] })).toEqual(["lca", "pwd"]);
    expect(await programs({ first_decided: ["..2020-12-31"] })).toEqual(["lca"]);
    expect(await programs({ employers: ["zenith"] })).toEqual(["pwd"]);
    expect(await programs({ name: ["acme law"], program: ["seasonal"] })).toEqual(["seasonal"]);
  });

  it("reads a day, a month or a year as a date's range, and refuses a day that isn't one", () => {
    const f = fieldOf(recordSet("firm-programs")!, "last_decided")!;
    expect(readRecordValue(f, "2024")).toBe("2024-01-01..2024-12-31");
    expect(readRecordValue(f, "2024-02")).toBe("2024-02-01..2024-02-29");
    expect(readRecordValue(f, "2024-03-05..")).toBe("2024-03-05..");
    expect(readRecordValue(f, "2024-02-30")).toBeNull();
    expect(readRecordValue(f, "2025..2024")).toBeNull();
  });
});

describe("the whitelist", () => {
  it("never writes a request's value into a statement", () => {
    const evil = "x' OR 1=1 --";
    const plan = planRecords(ask("perm-employers", { filters: { name: [evil], page: ["acme-corp"] } }), evil, 1, 25);
    expect(plan.sql).not.toContain("OR 1=1");
    expect(plan.sql).not.toContain("acme-corp");
    expect(plan.args).toContain("acme-corp");
  });

  it("reads a list from its address and writes it back the same", () => {
    const { query, refused } = parseSearch(
      new URLSearchParams("programs=perm,h1b-ranks&h1b-ranks.state=US,ca&h1b-ranks.fy=2026&h1b-ranks.by=fy&h1b-ranks.sort=n-asc&h1b-ranks.name=acme, corp"),
    );
    expect(refused).toEqual([]);
    expect(query.programs).toEqual(["perm"]);
    expect(query.records).toEqual({ set: "h1b-ranks", group: ["fy"], filters: { name: ["acme, corp"], fy: ["2026"], state: ["US", "CA"] }, sort: { key: "n", dir: "asc" } });
    expect(parseSearch(searchToParams(query)).query).toEqual(query);
    // A list's own key picks it.
    expect(parseSearch(new URLSearchParams("h1b-approvals.fy=2025")).query.records.set).toBe("h1b-approvals");
  });

  it("refuses, in words, what a list can't take, and one list at a time", () => {
    const refused: string[] = [];
    const got = readRecordAsk(
      new URLSearchParams("perm-employers.by=name,total&perm-employers.total=abc&perm-employers.sort=bogus-desc&perm-employers.page=Not A Slug!&h1b-ranks.state=CA"),
      ["perm-employers"],
      refused,
    );
    expect(got).toEqual({ set: "perm-employers", group: ["total"], filters: {}, sort: null });
    expect(refused).toHaveLength(5);
    expect(refused.filter((r) => /One list of records at a time/.test(r))).toHaveLength(1);
    const badState: string[] = [];
    expect(readRecordAsk(new URLSearchParams("h1b-ranks.state=california"), [], badState).filters).toEqual({});
    expect(badState).toHaveLength(1);
  });
});
