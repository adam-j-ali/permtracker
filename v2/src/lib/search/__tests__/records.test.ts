import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it, vi } from "vitest";

import {
  bandWords,
  choicesOf,
  columnsOf,
  EMPTY_RECORDS,
  fieldOf,
  groupable,
  planRecords,
  readRecordAsk,
  readRecordPage,
  readRecordValue,
  recordCsv,
  recordSet,
  sourceOf,
  valueWords,
  type RecordAsk,
  type RecordField,
  type RecordReader,
} from "@/lib/search/records";
import { PREMIUM_ROWS } from "@/lib/premiumPage";
import { RECORD_SETS } from "@/lib/search/recordSets";
import { isEarly } from "@/lib/uscisFigures";
import { APPEALS_SET } from "@/lib/eoirAppeals";
import { parseSearch, searchToParams } from "@/lib/search/query";
import { searchRows } from "@/lib/search/rowsHref";
import { makeRecords } from "./recordsFixture";

// The listed timelines' set is tested as it will be once the policy names the search.
vi.mock("@convex/lib/listedSearchText", () => ({ LISTED_SEARCH_OPEN: true }));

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
const page = (a: RecordAsk, text: string | null = null, newest: number | string | null = null, p = 1, per = 25) =>
  readRecordPage(a, text, p, per, read, newest);
const names = (got: Awaited<ReturnType<typeof page>>, key = "name") => got.rows.map((r) => r.values[key]);

describe("the filing month USCIS has reached", () => {
  it("gives each ended month's receipts checked and the share decided, never the month still filling", async () => {
    const got = await page(ask("uscis-receipt-months"));
    expect(got.rows.map((r) => [r.values.form, r.values.month, r.values.counted, r.values.decided, r.values.as_of])).toEqual([
      ["I-485", "2026-10", 200, 55, "2026-12-20"],
    ]);
  });
});

describe("PERM employers as rows", () => {
  it("list every employer in its own order, with the totals over all of them", async () => {
    const got = await page(ask("perm-employers"));
    expect(names(got)).toEqual(["Acme Corp", "Acme Labs, Inc.", "Zenith Health", "Solo Cafe"]);
    expect(got.groups).toBe(4);
    // The law firm in the same table is never an employer row.
    expect(got.total).toEqual({
      n: 4,
      sums: { total: 1250, certified: 1139, denied: 26, recent_12m: 312, perm_12m_n: 291, pwd_12m_n: 159 },
    });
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
      // One employer each: the band with a wage first, the one with none recorded last.
      [150_000, 1, 1200],
      [null, 1, 1],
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
    // Given backwards: the earlier first, each widened to its own end, as the case search reads one.
    expect(readRecordValue(f, "2025..2024")).toBe("2024-01-01..2025-12-31");
  });
});

describe("employers outside PERM", () => {
  it("reads employers with no PERM page one letter at a time, through the slug's own range", async () => {
    const a = await page(ask("other-employers"), null, "a");
    expect(names(a)).toEqual(["Alpine Farms", "Apex Data Inc", "Azure Ski Resort"]);
    expect(a.refused.join(" ")).toMatch(/read one letter at a time, so this shows A: pick another under First letter/);
    // A to Z is the slug's own order, which its index gives: nothing else in the order.
    const sql = planRecords(ask("other-employers"), null, 1, 25, "a").sql;
    expect(sql).toMatch(/slug >= \? AND slug < \?/);
    expect(sql).toMatch(/ORDER BY slug ASC LIMIT/);
    expect(names(await page(ask("other-employers", { sort: { key: "cases", dir: "desc" } }), null, "a"))).toEqual(["Apex Data Inc", "Alpine Farms", "Azure Ski Resort"]);
    expect(names(await page(ask("other-employers", { sort: { key: "name", dir: "desc" } }), null, "a"))).toEqual(["Azure Ski Resort", "Apex Data Inc", "Alpine Farms"]);
    expect(names(await page(ask("other-employers", { filters: { letter: ["z"] } }), null, "a"))).toEqual(["Zephyr Co"]);
    expect(names(await page(ask("other-employers", { filters: { letter: ["0-9"] } }), null, "a"))).toEqual(["7 Seas Shipping"]);
    const two = await page(ask("other-employers", { filters: { letter: ["b", "z"] } }), null, "a");
    expect(names(two)).toEqual(["Beacon Labs"]);
    expect(two.refused.join(" ")).toMatch(/read one letter at a time: the first one picked is shown/);
    // An employer's page reads its row whatever its letter; the box's words look within the letter.
    const zephyr = await page(ask("other-employers", { filters: { page: ["zephyr-co"] } }), null, "a");
    expect([names(zephyr), zephyr.refused]).toEqual([["Zephyr Co"], []]);
    expect(names(await page(ask("other-employers"), "ski", "a"))).toEqual(["Azure Ski Resort"]);
    const byLca = await page(ask("other-employers", { group: ["lca"] }), null, "a");
    expect(byLca.rows.map((r) => [r.values.lca, r.values.n])).toEqual([
      [0, 2],
      [100, 1],
    ]);
    // Nothing added up: the count alone walks the slug's index.
    expect(planRecords(ask("other-employers"), null, 1, 25, "a").countSql).toMatch(/^SELECT COUNT\(\*\) AS n_groups, COUNT\(\*\) AS n FROM employer_other_index WHERE/);
    // A letter is a filter, never a column or a group.
    expect(columnsOf(recordSet("other-employers")!).map((f) => f.key)).not.toContain("letter");
    expect(groupable(fieldOf(recordSet("other-employers")!, "letter")!)).toBe(false);
  });

  it("counts the lottery by employer and year, one year at a time, an employer page through every spelling the map gives it", async () => {
    const newest = await page(ask("h1b-lottery"), null, 2024);
    expect(newest.rows.map((r) => [r.values.employer, r.values.fy, r.values.selected_share])).toEqual([
      ["ACME CORP", 2024, 25],
      ["ACME CORPORATION", 2024, 25],
      ["ZENITH HEALTH", 2024, 50],
    ]);
    expect(newest.refused.join(" ")).toMatch(/read one lottery year at a time, so this shows FY2024: pick another under Lottery year/);
    const older = await page(ask("h1b-lottery", { filters: { fy: ["2021", "2023"] } }), null, 2024);
    expect(older.rows.map((r) => [r.values.employer, r.values.fy])).toEqual([["APEX DATA INC", 2021]]);
    expect(older.refused.join(" ")).toMatch(/read one lottery year at a time: the first one picked is shown/);
    // An employer page reads every year, the bound lifted.
    const acme = await page(ask("h1b-lottery", { filters: { page: ["acme-corp"] }, group: ["fy"], sort: { key: "fy", dir: "desc" } }), null, 2024);
    expect(acme.rows.map((r) => [r.values.fy, r.values.n, r.values.sum_registrations])).toEqual([
      [2024, 2, 1040],
      [2023, 1, 900],
    ]);
    expect(acme.refused).toEqual([]);
    expect(names(await page(ask("h1b-lottery", { filters: { selected_share: ["30.."] } }), null, 2024), "employer")).toEqual(["ZENITH HEALTH"]);
    expect(valueWords(fieldOf(recordSet("h1b-lottery")!, "selected_share")!, 33.3)).toBe("33.3%");
  });

  it("lists the likely cap-exempt employers by kind and state, each under its page's name", async () => {
    const all = await page(ask("cap-exempt"));
    expect(names(all)).toEqual(["State University", "Apex Data Inc", "Zenith Health", "New Lab LLC"]);
    expect(all.rows.map((r) => r.values.covered_share)).toEqual([99.2, 90, 90, 100]);
    expect(names(await page(ask("cap-exempt", { filters: { kind: ["research"] } })))).toEqual(["Apex Data Inc", "New Lab LLC"]);
    expect(names(await page(ask("cap-exempt", { filters: { state: ["CA", "MI"] } })))).toEqual(["State University", "Apex Data Inc"]);
    expect(names(await page(ask("cap-exempt"), "lab"))).toEqual(["New Lab LLC"]);
    const byKind = await page(ask("cap-exempt", { group: ["kind"] }));
    expect(byKind.rows.map((r) => [r.values.kind, r.values.n, r.values.sum_requests])).toEqual([
      ["research", 2, 20],
      ["affiliated", 1, 9],
      ["higher-ed", 1, 1200],
    ]);
  });

  it("lists ICE's OPT and CPT employers under ICE's own names, by year and list", async () => {
    const all = await page(ask("opt-employers"));
    expect(all.rows.map((r) => [r.values.year, r.values.list, r.values.employer])).toEqual([
      [2024, "cpt", "Amazon"],
      [2024, "opt", "Amazon"],
      [2024, "opt", "Acme"],
      [2019, "opt", "Amazon"],
    ]);
    expect(names(await page(ask("opt-employers", { filters: { list: ["opt"], year: ["2024"] } })), "employer")).toEqual(["Amazon", "Acme"]);
    const byName = await page(ask("opt-employers", { group: ["employer"] }));
    expect(byName.rows.map((r) => [r.values.employer, r.values.n, r.values.sum_total])).toEqual([
      ["Amazon", 3, 20000],
      ["Acme", 1, 900],
    ]);
  });
});

describe("the visa bulletin's cutoffs", () => {
  const cut = (got: Awaited<ReturnType<typeof page>>) =>
    got.rows.map((r) => [r.values.month, r.values.category, r.values.country, r.values.status, r.values.cutoff_day, r.values.moved]);

  it("opens on the employment charts' final action dates, newest bulletin first, each with its move", async () => {
    const got = await page({ ...ask("bulletin-cutoffs"), filters: { family: ["employment"], chart: ["final"] } });
    expect(cut(got)).toEqual([
      ["2026-12-01", "EB2", "india", "date", "2013-11-01", 31],
      ["2026-12-01", "EB2", "worldwide", "current", null, null],
      // The bulletin before was unavailable: no day to move from.
      ["2026-12-01", "EB3", "india", "date", "2014-01-01", null],
      ["2026-11-01", "EB2", "india", "date", "2013-10-01", null],
      ["2026-11-01", "EB2", "worldwide", "current", null, null],
      ["2026-11-01", "EB3", "india", "unavailable", null, null],
    ]);
    // From the cutoff to the bulletin's month: 13 years and a month, three leap days in them.
    expect(got.rows[0]!.values.behind).toBe(4778);
    const month = fieldOf(recordSet("bulletin-cutoffs")!, "month")!;
    expect(valueWords(month, "2026-12-01")).toBe("December 2026");
    expect(readRecordValue(month, "2026-12")).toBe("2026-12-01..2026-12-31");
  });

  it("finds by any chart, category, country, day, move or fiscal year, and counts by any of them", async () => {
    const india = await page(ask("bulletin-cutoffs", { filters: { country: ["india"], cutoff_day: ["..2013-12-31"] } }));
    expect(cut(india).map((r) => [r[0], r[4]])).toEqual([
      ["2026-12-01", "2013-11-01"],
      ["2026-11-01", "2013-10-01"],
    ]);
    expect((await page(ask("bulletin-cutoffs", { filters: { moved: ["1.."] } }))).groups).toBe(1);
    // Dates for filing: the same date both months, so it moved none.
    const filing = await page(ask("bulletin-cutoffs", { filters: { chart: ["filing"], month: ["2026-12-01..2026-12-31"] } }));
    expect(cut(filing)).toEqual([["2026-12-01", "EB2", "india", "date", "2015-01-15", 0]]);
    // A misprinted family cutoff ("2OCT91") has no day, as the site's own reader gives it none.
    const family = await page(ask("bulletin-cutoffs", { filters: { family: ["family"] } }));
    expect(cut(family).map((r) => [r[0], r[4]])).toEqual([
      ["2026-12-01", null],
      ["2026-11-01", "2008-09-22"],
    ]);
    // October's bulletin opens a fiscal year: November and December 2026 are FY2027.
    expect((await page(ask("bulletin-cutoffs", { filters: { fy: ["2027"] } }))).groups).toBe(10);
    const byStatus = await page(ask("bulletin-cutoffs", { group: ["status"] }));
    expect(byStatus.rows.map((r) => [r.values.status, r.values.n])).toEqual([
      ["date", 7],
      ["current", 2],
      ["unavailable", 1],
    ]);
  });
});

describe("USCIS's own figures", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("opens the posted times on USCIS's newest posting, each code under its own name, and a form's every posting", async () => {
    const newest = await page(ask("uscis-posted-times"), null, "2026-12-09");
    expect(vals(newest, "form", "category", "office", "posted")).toEqual([
      ["I-485", "Employment-based adjustment applications", "Nebraska Service Center", 9.5],
      // A code with no name of its own reads as the code.
      ["I-485", "Family-based adjustment applications", "HAR", 14],
      ["I-765", "C09", "Nebraska Service Center", 4],
    ]);
    expect(newest.refused.join(" ")).toMatch(
      /open on the newest posting day, Dec 9, 2026: pick a range under Posting day, or narrow by form, form's name, category or office, to read the others/,
    );
    const i485 = await page(ask("uscis-posted-times", { filters: { form: ["485"] }, sort: { key: "published", dir: "asc" } }), null, "2026-12-09");
    expect(vals(i485, "published", "posted")).toEqual([
      ["2026-11-10", 10],
      ["2026-12-09", 9.5],
      ["2026-12-09", 14],
    ]);
    expect(i485.refused).toEqual([]);
    expect((await page(ask("uscis-posted-times"), "nebraska", "2026-12-09")).groups).toBe(2);
    expect((await page(ask("uscis-posted-times"), "adjust status", "2026-12-09")).groups).toBe(2);
    const byOffice = await page(ask("uscis-posted-times", { group: ["office"] }), null, "2026-12-09");
    expect(vals(byOffice, "office", "n")).toEqual([
      ["Nebraska Service Center", 2],
      ["HAR", 1],
    ]);
    expect(valueWords(fieldOf(recordSet("uscis-posted-times")!, "posted")!, 9.5)).toBe("9.5 months");
  });

  it("counts every form by quarter and by month, USCIS's total rows left out", async () => {
    const quarters = await page(ask("uscis-form-quarters"));
    expect(vals(quarters, "form", "fy", "quarter", "received")).toEqual([
      ["I-140", 2026, 3, 40000],
      ["I-485", 2026, 3, 50000],
      ["I-485", 2026, 2, 45000],
    ]);
    expect(quarters.total.sums.received).toBe(135_000);
    expect(valueWords(fieldOf(recordSet("uscis-form-quarters")!, "quarter")!, 3)).toBe("Q3, April to June");
    const months = await page(ask("uscis-monthly-forms"));
    expect(vals(months, "month", "form", "basis")).toEqual([
      ["2026-10-01", "I-485", "Employment"],
      ["2026-10-01", "I-485", "Family"],
      ["2026-10-01", "N-400", "all"],
      ["2026-09-01", "N-400", "all"],
    ]);
    expect((await page(ask("uscis-monthly-forms", { filters: { basis: ["all"], fy: ["2027"] } }))).groups).toBe(1);
  });

  it("opens each office's figures on the newest quarter, an office's own on every quarter", async () => {
    const i485 = await page(ask("uscis-i485-offices"), null, "2026-06-30");
    expect(vals(i485, "office", "emp_pending", "all_pending")).toEqual([
      ["Montgomery", 90, 532],
      ["Anchorage", 40, 200],
    ]);
    expect(i485.refused.join(" ")).toMatch(/open on the newest quarter ended, Jun 30, 2026: pick a range under Quarter ended, or narrow by fiscal year, quarter, office, state or office code, to read the others/);
    const montgomery = await page(ask("uscis-i485-offices", { filters: { office: ["montgomery"] } }), null, "2026-06-30");
    expect(vals(montgomery, "quarter_end", "all_pending")).toEqual([
      ["2026-06-30", 532],
      ["2026-03-31", 504],
    ]);
    // USCIS held a count back: a blank cell, never a zero.
    expect(i485.rows[1]!.values.emp_denied).toBeNull();
    const n400 = await page(ask("uscis-n400-offices"), null, "2026-06-30");
    expect(vals(n400, "office", "all_pending")).toEqual([
      ["Phoenix", 9030],
      ["Tucson", 2000],
    ]);
    const i130 = await page(ask("uscis-i130-offices"), null, "2026-09-30");
    expect(vals(i130, "office", "all_pending")).toEqual([
      ["Houston", 100000],
      ["Dallas", 91000],
    ]);
    const i765 = await page(ask("uscis-i765-categories"), null, "2026-06-30");
    expect(vals(i765, "code", "all_pending")).toEqual([
      ["C09", 390210],
      ["C26", 35000],
    ]);
    expect((await page(ask("uscis-i765-categories", { filters: { code: ["c09"] } }), null, "2026-06-30")).groups).toBe(2);
  });

  it("reads the I-140 and waiting counts from the newest report, an older one by its date", async () => {
    const i140 = await page(ask("uscis-i140-class-country"), null, "2025-12-31");
    expect(vals(i140, "country", "measure", "count")).toEqual([
      ["All Countries", "total", 140000],
      ["India", "approved_NIW", 3000],
      ["India", "pending", 20000],
    ]);
    const older = await page(ask("uscis-i140-class-country", { filters: { report: ["2025-07-01..2025-09-30"] } }), null, "2025-12-31");
    expect(vals(older, "count")).toEqual([[120000], [25000]]);
    const waiting = await page(ask("uscis-eb-awaiting"), null, "2026-06-01");
    expect(vals(waiting, "country", "category", "count")).toEqual([
      ["India", "EB2", 400000],
      ["India", "EB3", 140000],
      ["China", "EB2", 60000],
    ]);
    // USCIS's totals left out, the rows add up to the report's total.
    expect(waiting.total.sums.count).toBe(600_000);
    const family = await page(ask("uscis-family-awaiting"), null, "2026-09-30");
    expect(vals(family, "country", "category", "count")).toEqual([
      ["Mexico", "F4", 200000],
      ["India", "F4", 60000],
    ]);
    expect(family.total.sums.count).toBe(260_000);
  });

  it("reads the I-485 inventory cell by cell, a cell USCIS hides never as zero, and never adds two reports", async () => {
    const cells = await page(ask("i485-inventory", { sort: { key: "count", dir: "desc" } }), null, "2026-11-09");
    expect(vals(cells, "country", "category", "status", "priority_month", "count", "at_least", "at_most")).toEqual([
      ["India", "EB2", "awaiting", "2014-02", 900, 900, 900],
      // USCIS gives no year before its first column.
      ["India", "EB2", "available", null, 13, 13, 13],
      ["India", "EB2", "awaiting", "2014-03", null, 1, 10],
      ["Rest of the World", "EW3", "available", "2021-12", null, 1, 10],
    ]);
    expect(valueWords(fieldOf(recordSet("i485-inventory")!, "count")!, null)).toBe("Not published");
    expect(cells.total.sums).toEqual({ at_least: 915, at_most: 933, hidden: 2 });

    const grouped = await page(ask("i485-inventory", { group: ["country"] }), null, "2026-11-09");
    expect(vals(grouped, "country", "n", "sum_at_least", "sum_at_most", "sum_hidden")).toEqual([
      ["India", 3, 914, 923, 1],
      ["Rest of the World", 1, 1, 10, 1],
    ]);
    // Two reports count the same applications twice: added up only inside each report.
    const both = { report: ["2026-10-01..2026-11-30"] };
    const mixed = await page(ask("i485-inventory", { group: ["country"], filters: both }));
    expect(vals(mixed, "country", "sum_at_least")).toEqual([["India", null], ["Rest of the World", 1]]);
    expect(mixed.total.sums).toEqual({});
    const byReport = await page(ask("i485-inventory", { group: ["report_month"], filters: both }));
    expect(vals(byReport, "report_month", "sum_at_least")).toEqual([["2026-11", 915], ["2026-10", 950]]);
    expect(byReport.total.sums).toEqual({});
  });

  it("counts requests for evidence by visa and month, each share as the RFE page works it out", async () => {
    const got = await page(ask("uscis-i129-rfe"));
    expect(vals(got, "month", "visa", "rfe_share", "rfe_approved_share")).toEqual([
      ["2026-01-01", "h1b", 11, 80.6],
      // FY2026's December is December 2025; nothing decided is no share.
      ["2025-12-01", "h1b", 10, 79.3],
      ["2025-12-01", "o", null, null],
      ["2025-12-01", "tn", 15.3, 64.9],
    ]);
    expect((await page(ask("uscis-i129-rfe", { filters: { rfe_share: ["12.."] } }))).groups).toBe(1);
  });
});

describe("USCIS's DACA, TPS, humanitarian, waiver and EB-5 figures", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("reads each period as last printed, with petitions received that were printed once marked", async () => {
    const got = await page(ask("uscis-humanitarian", { filters: { petition: ["vawa"] } }));
    expect(vals(got, "quarter_end", "covers", "received", "early")).toEqual([
      ["2026-09-30", "quarter", 3000, 1],
      ["2026-03-31", "quarter", 18330, 0],
      ["2025-09-30", "fiscal_year", 58592, 1],
      ["2023-09-30", "fiscal_year", 50000, 0],
    ]);
    // The search's mark is the readers' own rule.
    const printed = db.prepare("SELECT f.* FROM uscis_quarterly_figures f JOIN uscis_figure_periods p USING (family, breakdown, period, fy, quarter) WHERE measure = 'received' AND family IN ('vawa', 'sij')").all() as never[];
    const all = await page(ask("uscis-humanitarian", { filters: { received: ["0.."] } }));
    expect(all.rows.filter((r) => r.values.early === 1).length).toBe(printed.filter((f: Parameters<typeof isEarly>[1] & { family: "vawa" }) => isEarly(f.family, f)).length);
    expect(vals(await page(ask("uscis-humanitarian", { filters: { petition: ["u_visa"] } })), "who", "approved", "bfd_granted")).toEqual([["principal", 700, 4000]]);
    expect(vals(await page(ask("uscis-sij-timing")), "which", "quarter_end", "fy", "petitions", "average_days")).toEqual([["Approved", "2025-11-30", 2026, 5000, 164.2]]);
  });

  it("says a withheld count isn't published, and never adds it up as zero", async () => {
    const tps = recordSet("uscis-tps")!;
    const got = await page(ask("uscis-tps", { sort: { key: "country", dir: "asc" } }));
    expect(got.rows.map((r) => [r.values.country, valueWords(fieldOf(tps, "received")!, r.values.received)])).toEqual([
      ["Burma", "Not published"],
      ["Every country", "100"],
      ["Haiti", "95"],
    ]);
    expect(recordCsv(tps, { group: [], filters: {} }, "").row(got.rows[0]!)).toContain("Not published");
    const byQuarter = await page(ask("uscis-waivers", { group: ["quarter"], sort: { key: "quarter", dir: "asc" } }));
    expect(vals(byQuarter, "quarter", "n", "sum_received")).toEqual([[3, 1, 40], [4, 2, null]]);
    expect(recordCsv(recordSet("uscis-waivers")!, { group: ["quarter"], filters: {} }, "").row(byQuarter.rows[1]!)).toContain("Not published");
    // No total is given when a part of it is missing, on the list or its groups.
    expect(byQuarter.total.sums).not.toHaveProperty("received");
    expect((await page(ask("uscis-waivers"))).total.sums).not.toHaveProperty("received");
    expect((await page(ask("uscis-waivers", { filters: { form: ["601"] } }))).total.sums.received).toBe(90);
    expect((await page(ask("uscis-eb5-receipts"))).total.sums.received).toBe(100);
  });

  it("opens on the newest DACA quarter, and tells places from request types", async () => {
    expect(vals(await page(ask("uscis-daca-active"), null, "2026-09-30"), "who", "active")).toEqual([["Mexico", 356920]]);
    expect(vals(await page(ask("uscis-daca-requests", { sort: { key: "accepted", dir: "asc" } })), "place", "request", "accepted")).toEqual([
      ["Everywhere", "renewal", 288764],
      ["Mexico", "renewal", 3000000],
    ]);
  });
});

describe("State's consular figures", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("reads a month held as its month by the month alone, and a range at most its span, newest kept", async () => {
    const newest = await page(ask("iv-issued", { filters: { dim: ["fsc"] } }), null, "2026-02");
    expect(vals(newest, "place", "visa_class", "issued")).toEqual([
      ["Mexico", "IR1", 3000],
      ["India", "IR1", 900],
      ["India", "E21", 300],
    ]);
    expect(newest.refused.join(" ")).toMatch(/open on the newest month, February 2026/);
    const plan = planRecords(ask("iv-issued"), null, 1, 25, "2026-02");
    // The month's own column against months, which its key's index reads.
    expect(plan.sql).toMatch(/WHERE month >= \? AND month <= \?/);
    expect(plan.args.slice(0, 2)).toEqual(["2026-02", "2026-02"]);
    // Every month asked: cut to the newest 24, so 2023 isn't read, and the answer says so.
    const all = await page(ask("iv-issued", { filters: { place: ["india"], month: ["2017-01-01.."] }, group: ["visa_class"] }), null, "2026-02");
    expect(vals(all, "visa_class", "n", "sum_issued")).toEqual([
      ["E21", 2, 550],
      ["IR1", 1, 900],
    ]);
    expect(all.refused.join(" ")).toMatch(/read 24 months at a time, so this shows March 2024 to the newest/);
    // Temporary visas read 12: June 2025 is in, January 2024 out.
    const mumbai = await page(ask("niv-issued", { filters: { post: ["mumbai"], visa_class: ["h1b"], month: ["..2026-02-28"] } }), null, "2026-02");
    expect(vals(mumbai, "month", "issued")).toEqual([
      ["2025-06", 9000],
      ["2026-02", 5000],
    ]);
  });

  it("counts by class without the class's own index, and finds refusals, schedules and waits", async () => {
    expect(planRecords(ask("niv-issued", { group: ["visa_class"] }), null, 1, 25, "2026-02").sql).toMatch(/GROUP BY NULLIF\(\+visa_class/);
    const refusals = await page(ask("visa-refusals", { filters: { ground: ["public charge"] } }));
    expect(vals(refusals, "fy", "iv_found", "iv_overcome")).toEqual([
      [2024, 1008, 846],
      [2023, 1200, 900],
    ]);
    const sched = await page(ask("iv-scheduling"), null, "2026-12-08");
    expect(vals(sched, "post", "category", "behind")).toEqual([
      ["Mumbai (Bombay)", "family", 22],
      ["Mumbai (Bombay)", "employment", 14],
      ["Abidjan", "employment", 0],
      // No month shown: no figure, never caught up.
      ["Abidjan", "immediate", null],
    ]);
    const waits = await page(ask("visa-waits", { filters: { column: ["h-l-o-p-q-next"] } }), null, "2026-11-24");
    expect(vals(waits, "post", "wait_text", "days")).toEqual([
      ["Hyderabad", "6.5 Months", 195],
      ["Chennai (Madras)", "< 0.5 Month", 15],
    ]);
    expect(valueWords(fieldOf(recordSet("visa-waits")!, "column")!, "b1-b2-average")).toBe("Visitors (B1/B2), last month's average wait");
  });
});

describe("employer compliance records", () => {
  it("leaves out a debarment DOL took off its list, from the rows, the count and a search for its name", async () => {
    const all = await page(ask("debarments"));
    expect(all.total?.n).toBe(2);
    expect(JSON.stringify(all.rows)).not.toContain("Taken Back");
    expect((await page(ask("debarments", { filters: { entity: ["taken back"] } }))).total?.n).toBe(0);
  });

  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("finds each list by an employer page, a word or a yes and no, and names the willful list from the map's pages", async () => {
    expect(vals(await page(ask("warn-notices", { filters: { page: ["acme-corp"] } })), "notice_date", "employees")).toEqual([
      ["2026-11-16", 33],
      ["2025-03-01", 100],
    ]);
    expect(vals(await page(ask("warn-notices", { filters: { matched: ["0"] } })), "company")).toEqual([["Corner Diner"]]);
    // No legal name: the trade name.
    expect(vals(await page(ask("wage-hour-cases", { filters: { h2a_violations: ["1.."] } })), "name", "back_wages")).toEqual([["Sunny Farms", 5567.57]]);
    expect(vals(await page(ask("osha-inspections", { filters: { still_open: ["1"] } })), "name", "type")).toEqual([["ACME CORP", "B"]]);
    expect(valueWords(fieldOf(recordSet("osha-inspections")!, "type")!, "M")).toBe("After a death or catastrophe");
    expect(valueWords(fieldOf(recordSet("taa-petitions")!, "outcome")!, "C2")).toBe("Certified: work moved abroad or bought from abroad");
    // A spelling's name is its page's; one the map doesn't hold has none, and an employer page reads every spelling.
    const willful = await page(ask("willful-lcas"));
    expect(vals(willful, "name", "fy", "lcas")).toEqual([
      ["Acme Corp", 2016, 40],
      ["Zenith Health", 2015, 3],
      [null, 2017, 2],
    ]);
    expect(vals(await page(ask("willful-lcas", { filters: { page: ["acme-corp"] } })), "lcas")).toEqual([[40]]);
  });
});

describe("wages", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("reads DOL's levels one job and one wage year at a time, each level yearly by the wage tools' own rule", async () => {
    const opened = await page(ask("wage-levels", { filters: { collection: ["alc"] } }), null, 2026);
    expect(vals(opened, "area", "title", "l1", "l2", "l4")).toEqual([
      // Hourly figures times 2,080.
      ["San Francisco-Oakland-Berkeley, CA", "Software Developers", 104_000, 124_800, 166_400],
      ["Boston-Cambridge-Newton, MA-NH", "Software Developers", 83_200, 104_000, 145_600],
    ]);
    expect(opened.refused.join(" ")).toMatch(/read one job at a time, so this shows 15-1252: pick another under Job code/);
    // Its own index: the job's code alone, the year and the collection kept off the year's key.
    const plan = planRecords(ask("wage-levels", { filters: { collection: ["alc"] } }), null, 1, 25, 2026);
    expect(plan.sql).toMatch(/WHERE soc7 = \? AND \+collection = \? AND \+wage_year = \?/);
    // A code with O*NET's digits reads as the code, matched whole; a part of one is no code.
    const soc = fieldOf(recordSet("wage-levels")!, "soc7")!;
    expect([readRecordValue(soc, "25-1011.00"), readRecordValue(soc, "25-10")]).toEqual(["25-1011", null]);
    // DOL's "Annual Wage" rows and an unlabelled yearly one stay as published; an area's words read every year.
    const teachers = await page(ask("wage-levels", { filters: { soc7: ["25-1011"], area: ["boston"] } }), null, 2026);
    expect(vals(teachers, "wage_year", "l1")).toEqual([
      [2026, 90_000],
      [2022, 80_000],
    ]);
    expect(teachers.refused).toEqual([]);
  });

  it("finds BLS's pay one kind of area at a time unless a job is named, and PERM's wages by job and state", async () => {
    const nation = await page(ask("oews-wages"), null, "1");
    expect(vals(nation, "title", "a_median")).toEqual([
      ["Registered Nurses", 94_000],
      ["Software Developers", 133_000],
    ]);
    const software = await page(ask("oews-wages", { filters: { title: ["software"] } }), null, "1");
    expect(vals(software, "area", "a_p90", "top_coded")).toEqual([
      ["U.S.", 208_000, null],
      ["California", null, "a_p90"],
    ]);
    expect(valueWords(fieldOf(recordSet("oews-wages")!, "h_median")!, 63.94)).toBe("$63.94");
    const states = await page(ask("perm-wage-stats", { filters: { kind: ["occupationState"] }, sort: { key: "p50", dir: "desc" } }));
    expect(vals(states, "state", "p50")).toEqual([
      ["CA", 167_149],
      ["IA", 99_549],
    ]);
  });
});

describe("jobs", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("reads the sponsor finder's table one job at a time, opening on every job, every state a total of its own", async () => {
    const every = await page(ask("sponsor-jobs", { filters: { state: ["US"] } }));
    expect(vals(every, "name", "soc", "state", "filed")).toEqual([
      ["Acme Corp", "", "US", 1200],
      ["Zenith Health", "", "US", 9],
    ]);
    const soc = fieldOf(recordSet("sponsor-jobs")!, "soc")!;
    expect(valueWords(soc, "")).toBe("Every job");
    expect(every.refused.join(" ")).toMatch(/read one job at a time, so this shows Every job: pick another under Job code/);
    // The job's own rows only: never every job's beside them.
    const byState = await page(ask("sponsor-jobs", { filters: { soc: ["15-1252"] }, group: ["state"] }));
    expect(vals(byState, "state", "n", "sum_filed")).toEqual([
      ["US", 1, 800],
      ["WA", 1, 700],
    ]);
    expect(planRecords(ask("sponsor-jobs", { filters: { soc: ["15-1252", "13-2011"] } }), null, 1, 25).refused.join(" ")).toMatch(
      /read one job at a time: the first one picked is shown/,
    );
  });

  it("lists seasonal job orders by kind, place and wage", async () => {
    const got = await page(ask("job-orders", { filters: { feed: ["h2a", "h2b"] } }));
    expect(vals(got, "employer", "feed", "wage", "wage_unit")).toEqual([
      ["Alpine Farms", "h2a", 12.27, "HOUR"],
      ["Azure Ski Resort", "h2b", 18.5, "HOUR"],
    ]);
    expect(valueWords(fieldOf(recordSet("job-orders")!, "wage")!, 12.27)).toBe("$12.27");
    expect((await page(ask("job-orders", { filters: { worksite_state: ["CO"] } }))).groups).toBe(1);
  });
});

describe("policy", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("lists notices newest first, each list of agencies in words, found by its summary, and rules by their stages", async () => {
    expect(vals(await page(ask("policy-notices")), "published", "source", "agencies")).toEqual([
      ["2026-12-11", "federal-register", "Employment and Training Administration, Labor Department"],
      ["2026-11-02", "oflc", null],
    ]);
    expect((await page(ask("policy-notices"))).rows.map((r) => r.sourceUrl)).toEqual(["https://www.federalregister.gov/d/2026-25224", undefined]);
    expect(vals(await page(ask("policy-notices"), "prevailing"), "title")).toEqual([["Improving Wage Protections"]]);
    const rules = await page(ask("rule-pipeline"));
    expect(vals(rules, "rin", "review", "proposed")).toEqual([
      ["1205-AC29", "Proposed Rule", "2026-11-17"],
      ["1205-AC30", "Final Rule", "2026-03-27"],
      ["1615-AD00", null, null],
    ]);
  });
});

describe("the Supreme Court's immigration cases", () => {
  it("lists them newest first, opens the opinion or else the docket, and finds one by its question", async () => {
    const all = await page(ask("supreme-court"));
    expect(all.rows.map((r) => [r.values.name, r.sourceUrl])).toEqual([
      ["Mullin v. O.L.", "https://www.supremecourt.gov/opinions/25pdf/25-5_test.pdf"],
      ["N. v. Holder", "https://www.supremecourt.gov/d/08-681"],
    ]);
    expect((await page(ask("supreme-court"), "stopped at the border")).rows).toHaveLength(1);
    expect((await page(ask("supreme-court", { filters: { outcome: ["Vacated"] } }))).rows).toHaveLength(1);
  });
});

describe("DOL's own figures", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("counts decisions by day and fiscal year, and lists each DOL date's figures from the reading recorded last", async () => {
    const byYear = await page(ask("daily-decisions", { filters: { source: ["dol-disclosure"] }, group: ["fy"], sort: { key: "fy", dir: "desc" } }));
    expect(vals(byYear, "fy", "n", "sum_total")).toEqual([
      [2026, 1, 920],
      [2025, 1, 700],
    ]);
    const times = await page(ask("dol-times", { sort: { key: "as_of", dir: "asc" } }));
    // The PERM date's two readings give one set of PERM rows, the later one's (300 days, not 290); each wage date its own.
    expect(vals(times, "as_of", "kind", "month", "days", "remaining")).toEqual([
      ["2026-10-31", "perm_average_days", null, 300, null],
      ["2026-10-31", "perm_queue", "2025-03", null, null],
      ["2026-10-31", "pwd_perm_backlog", "2026-07", null, 120],
      ["2026-10-31", "pwd_queue_non_oews", null, null, null],
      ["2026-10-31", "pwd_queue_oews", "2026-08", null, null],
      ["2026-11-30", "pwd_perm_backlog", "2026-07", null, 100],
      ["2026-11-30", "pwd_queue_non_oews", null, null, null],
      ["2026-11-30", "pwd_queue_oews", "2026-08", null, null],
    ]);
  });
});

describe("occupations", () => {
  const vals = (got: Awaited<ReturnType<typeof page>>, ...keys: string[]) => got.rows.map((r) => keys.map((k) => r.values[k]));

  it("reads job titles one letter at a time unless a job code names them, and O*NET's occupations by what the work is", async () => {
    const a = await page(ask("soc-titles"), null, "a");
    expect(vals(a, "title", "soc7", "filings")).toEqual([
      ["Architect", "15-1299", 9129],
      ["Architect", "17-1011", 4000],
      ["Application Developer", "15-1252", 3000],
    ]);
    expect(a.refused.join(" ")).toMatch(/read one letter at a time, so this shows A/);
    const code = await page(ask("soc-titles", { filters: { soc7: ["15-1252"] } }), null, "a");
    expect([vals(code, "title"), code.refused]).toEqual([[["Software Engineer"], ["Application Developer"]], []]);
    expect(vals(await page(ask("onet"), "network software"), "onet_code", "job_zone")).toEqual([["15-1252.00", 4]]);
  });
});

/** A value each kind of filter takes, for the checks below that every filter reads. */
function sampleValue(f: RecordField): string | null {
  switch (f.kind) {
    case "text":
      return f.exact ? "15-1252" : "a";
    case "number":
      return "0..";
    case "date":
      return "1990..";
    case "choice":
      return choicesOf(f, 2026)[0]?.value ?? null;
    case "page":
      return "acme-corp";
  }
}

describe("what people report", () => {
  it("opens on every step with its middle wait, and too few said as such: the one 9 in 10 are within needs ten", async () => {
    const got = await page(ask("reported-steps", { group: ["step"] }));
    expect(got.rows.map((r) => [r.values.step, r.values.n, r.values.mid_days, r.values.p90_days])).toEqual([
      // 10, 100, 120, 140, 161, 200 and 300 days: the 4th. Nine in ten of seven would be the longest wait, so none.
      ["i485-gc", 7, 140, null],
      ["consular-visa", 1, null, null],
      ["i140", 1, null, null],
    ]);
    // The three steps' waits have no middle between them.
    expect(got.total).toEqual({ n: 9, sums: {} });
    expect(got.groups).toBe(3);
  });

  it("answers any mix: a step at one office, by category, by premium, and in a range of months", async () => {
    const sanJose = { step: ["i485-gc"], office: ["san jose"] };
    const got = await page(ask("reported-steps", { filters: sanJose, group: ["office", "form"] }));
    // 100, 120, 140, 161, 200 and 300: halfway between the 3rd and the 4th, 150.5, in whole days.
    expect(got.rows.map((r) => r.values)).toEqual([{ office: "San Jose, California", form: "I-485", n: 6, mid_days: 151, p90_days: null }]);
    expect(got.total.wait).toEqual({ middle: 151, p90: null });
    const spring = await page(ask("reported-steps", { filters: { ...sanJose, finished: ["2026-04-01..2026-05-31"] } }));
    expect(spring.rows.map((r) => r.values.days)).toEqual([140, 120, 100]);
    // Three is too few for a middle value.
    expect(spring.total).toEqual({ n: 3, sums: {}, wait: null });
    expect((await page(ask("reported-steps", { group: ["month"], filters: { step: ["i140"] } }))).rows[0]!.values.month).toBe("2025-12");
    expect((await page(ask("reported-steps", { filters: { premium: ["premium"], center: ["TSC"] } }))).total.n).toBe(1);
  });

  it("sorts groups by the middle wait, a group with too few last either way", async () => {
    for (const dir of ["asc", "desc"] as const) {
      const got = await page(ask("reported-steps", { filters: { step: ["i485-gc"] }, group: ["office"], sort: { key: "days", dir } }));
      expect(got.sort).toEqual({ key: "days", dir });
      expect(got.rows[0]!.values.office).toBe("San Jose, California");
      expect(got.rows.at(-1)!.values.mid_days).toBeNull();
    }
  });

  it("reads no wait where the rows mix steps: a biometrics wait and a green card's have no middle between them", async () => {
    const all = await page(ask("reported-steps"));
    expect(all.total).not.toHaveProperty("wait");
    const byOffice = await page(ask("reported-steps", { group: ["office"], sort: { key: "days", dir: "asc" } }));
    expect(byOffice.sort).toEqual({ key: "n", dir: "desc" });
    expect(Object.keys(byOffice.rows[0]!.values)).toEqual(["office", "n"]);
    const byStep = await page(ask("reported-steps", { group: ["step", "office"] }));
    expect(byStep.rows[0]!.values).toHaveProperty("mid_days");
    expect(byStep.total).not.toHaveProperty("wait");
  });

  it("says a middle wait in the download, and too few where there is none", async () => {
    const a = ask("reported-steps", { filters: { step: ["i485-gc"] }, group: ["office"] });
    const csv = recordCsv(recordSet("reported-steps")!, a, "");
    const rows = (await page(a)).rows.map(csv.row);
    expect(csv.header).toEqual(["USCIS office", "Finished steps", "Middle wait (days)", "9 in 10 within (days)"]);
    // Six cases have a middle; nine in ten needs ten of them.
    expect(rows[0]).toEqual(["San Jose, California", 6, 151, "Too few"]);
    expect(rows[1]!.slice(2)).toEqual(["Too few", "Too few"]);
  });

  it("lists the cases posted in public alone: one shared on this site is never a row", async () => {
    const got = await page(ask("reported-cases"));
    expect(got.rows.map((r) => r.values.found)).toEqual(["Discord", "Telegram", "Reddit", "Community sheet", "Community sheet"]);
    expect((await page(ask("reported-cases", { filters: { office: ["houston"] } }))).groups).toBe(0);
    expect((await page(ask("reported-cases", { filters: { premium: ["with-filing"] } }))).groups).toBe(1);
    // A date given as its month alone reads as the month.
    const f = fieldOf(recordSet("reported-cases")!, "on_priority_date")!;
    expect(valueWords(f, "2022-03")).toBe("March 2022");
  });

  it("lists the consulate's own steps apart, and never a report made on this site", async () => {
    const got = await page(ask("consulate-reports"));
    // A case with no consulate step (a) isn't one; one with a consulate alone (h) is.
    expect(got.rows.map((r) => [r.values.consulate, r.values.interview, r.values.wait])).toEqual([
      [null, "2026-04-20", null], // the documents' day is given as a month alone
      ["Mumbai", "2026-04-10", 90],
      ["Mumbai", "2026-03-11", 60],
      ["Mumbai", null, null],
    ]);
    const mumbai = { consulate: ["mumbai"] };
    expect((await page(ask("consulate-reports", { filters: { ...mumbai, outcome: ["issued"] } }))).rows.map((r) => r.values.visa_days)).toEqual([9]);
    expect((await page(ask("consulate-reports", { filters: { interview: ["2026-04-01..2026-04-30"], kind: ["employment"] } }))).total.n).toBe(1);
    // What followed the interview, by any one of its days; a report made on this site stays out by them too.
    const held = await page(ask("consulate-reports", { filters: { held: ["2026-01-01..2026-12-31"] } }));
    expect(held.rows.map((r) => [r.values.held, r.values.passport_back, r.values.entered, r.values.hold_days])).toEqual([["2026-03-11", "2026-03-25", "2026-04-02", 9]]);
    expect((await page(ask("reported-cases", { filters: { on_us_entry: ["2026-04-01..2026-04-30"] } }))).total.n).toBe(1);
    const byMonth = await page(ask("consulate-reports", { filters: mumbai, group: ["consulate", "interview_month", "outcome"], sort: { key: "interview_month", dir: "desc" } }));
    expect(byMonth.rows.map((r) => [r.values.interview_month, r.values.outcome, r.values.n])).toEqual([
      ["2026-04", "221g", 1],
      ["2026-03", "issued", 1],
      [null, null, 1],
    ]);
  });
});

describe("a date some rows print as a month alone", () => {
  it("is in its month's range, and in no later one", async () => {
    db.exec("INSERT INTO warn_notices (id, state, notice_date, company, source_url, fetched_at) VALUES ('nj-1', 'NJ', '2019-10', 'Month Alone Co', 'https://nj.gov', '2019-11-01')");
    const held = async (range: string) => (await page(ask("warn-notices", { filters: { notice_date: [range] } }))).total.n;
    expect(await held("2019-10-01..2019-10-31")).toBe(1);
    expect(await held("2019-09-01..2019-09-30")).toBe(0);
    expect(await held("2019-11-01..2019-11-30")).toBe(0);
    db.exec("DELETE FROM warn_notices WHERE id = 'nj-1'");
  });
});

describe("every list", () => {
  // The value a bound set opens on, as the read layer finds it (src/lib/db/records.ts newestOf).
  const opening = (key: string): number | string | null => {
    const set = recordSet(key)!;
    if (!set.bound) return null;
    if (set.bound.open !== undefined) return set.bound.open;
    const f = fieldOf(set, set.bound.field)!;
    const got = db.prepare(`SELECT MAX(${f.sql}) AS v FROM ${sourceOf(set)}`).get() as { v: number | string | null };
    return got.v;
  };

  it.each(RECORD_SETS.map((s) => [s.key]))("%s reads every column's order both ways, every group and every filter", async (key) => {
    const set = recordSet(key)!;
    const newest = opening(key);
    // Whoever reads it starts with rows: the tables above hold some for each list's first view.
    expect((await page(ask(key), null, newest)).groups).toBeGreaterThan(0);
    for (const f of columnsOf(set)) {
      for (const dir of ["asc", "desc"] as const) {
        const got = await page(ask(key, { sort: { key: f.key, dir } }), null, newest);
        expect(got.sort, `${key} ${f.key} ${dir}`).toEqual({ key: f.key, dir });
      }
    }
    for (const f of set.fields.filter(groupable)) {
      const got = await page(ask(key, { group: [f.key] }), null, newest);
      expect(got.groups, `${key} by ${f.key}`).toBeGreaterThan(0);
    }
    for (const f of set.fields) {
      const v = sampleValue(f);
      if (v === null) continue;
      const value = readRecordValue(f, v);
      expect(value, `${key}.${f.key}`).not.toBeNull();
      await expect(page(ask(key, { filters: { [f.key]: [value!] } }), "a", newest)).resolves.toBeDefined();
    }
  });

  it.each(RECORD_SETS.map((s) => [s.key]))("%s is declared whole: its title, sort, ties and pages name its own columns", (key) => {
    const set = recordSet(key)!;
    const cols = columnsOf(set).map((f) => f.key);
    expect(cols).toContain(set.title);
    expect(cols).toContain(set.sort.key);
    // The address keeps a list's grouping and order under these.
    for (const k of ["by", "sort"]) expect(fieldOf(set, k), `${key}.${k}`).toBeNull();
    for (const k of set.lead) expect(fieldOf(set, k), `${key} lead ${k}`).not.toBeNull();
    if (set.bound) expect(fieldOf(set, set.bound.field)).not.toBeNull();
    if (set.pin) expect(fieldOf(set, set.pin.field)).not.toBeNull();
    // A page filter reads an entity's page, so its set links to that kind's pages; a list of entities has a family,
    // so a withheld one's rows are left out of every read.
    if (set.fields.some((f) => f.kind === "page")) expect(set.link, key).toBeDefined();
    if (set.link) expect(set.family, key).toBeDefined();
    if (set.rowLink && "cols" in set.rowLink) for (const c of set.rowLink.cols) expect(cols, `${key} rowLink ${c}`).toContain(c);
    expect(set.link && set.rowLink, `${key} links one way`).toBeFalsy();
  });

  it.each(RECORD_SETS.map((s) => [s.key]))("%s writes no request's value into a statement", (key) => {
    const set = recordSet(key)!;
    const evil = "x' OR 1=1 --";
    const filters: RecordAsk["filters"] = {};
    for (const f of set.fields) {
      if (f.kind === "text") filters[f.key] = [evil];
      // A choice, a number, a date and a page refuse it before any plan.
      else expect(readRecordValue(f, evil), `${key}.${f.key}`).toBeNull();
    }
    const plan = planRecords(ask(key, { filters }), evil, 1, 25, opening(key));
    expect(plan.sql).not.toContain("OR 1=1");
    expect(plan.countSql).not.toContain("OR 1=1");
  });
});

describe("premium processing by form", () => {
  it("lists the premium page's own filings, a share only over the floor and on the period read", async () => {
    const got = await page(ask("premium-processing"));
    expect(got.rows.map((r) => [r.values.name, r.values.business_days, r.values.fee])).toEqual(
      [...PREMIUM_ROWS].sort((a, b) => a.days - b.days).map((r) => [r.name, r.days, r.fee]),
    );
    const i140 = await page(ask("premium-processing", { filters: { form: ["I-140"] } }));
    expect(i140.rows.map((r) => [r.values.business_days, r.values.decided_in, r.values.watched, r.values.met_share])).toEqual([
      [15, 7, 200, 95],
      [45, null, null, null],
    ]);
    expect((await page(ask("premium-processing", { filters: { form: ["I-765"] } }))).rows[0]!.values).toMatchObject({ watched: null, met_share: null });
    expect(names(await page(ask("premium-processing"), "niw"))).toEqual(["EB-1C or NIW petition (I-140)"]);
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

describe("immigration appeals as counts", () => {
  /** What an address of the search opens, read the way the route reads it. */
  const opens = (href: string) => page(parseSearch(new URL(href, "https://permtracker.app").searchParams).query.records);

  it("read any one field alone, or several together", async () => {
    const total = async (filters: Record<string, string>) => (await opens(searchRows(APPEALS_SET, filters))).total.sums.appeals;
    expect(await total({})).toBe(21_051);
    expect(await total({ fy_filed: "1984" })).toBe(7);
    expect(await total({ fy_decided: "2026" })).toBe(41);
    expect(await total({ kind: "bond" })).toBe(3);
    expect(await total({ filed_by: "government" })).toBe(1);
    expect(await total({ custody: "detained" })).toBe(43);
    expect(await total({ outcome: "waiting" })).toBe(21_003);
    expect(await total({ decision: "soriano" })).toBe(7);
    expect(await total({ nationality: "mex" })).toBe(21_001);
    expect(await total({ nationality: "mexico", outcome: "waiting", kind: "removal" })).toBe(21_000);
    // The page's last segment opens every result it holds.
    expect(await total({ outcome: "ended,other", kind: "removal" })).toBe(47);
  });

  it("group by any mix, a missing value in words and a count of one given as it is", async () => {
    const got = await page(ask(APPEALS_SET, { group: ["fy_decided", "outcome"], sort: { key: "appeals", dir: "asc" } }));
    const set = recordSet(APPEALS_SET)!;
    expect(got.rows.map((r) => [valueWords(fieldOf(set, "fy_decided")!, r.values.fy_decided, true), r.values.outcome, r.values.sum_appeals])).toEqual([
      ["FY2026", "remanded", 1],
      ["FY1986", "other", 7],
      ["FY2026", "ended", 40],
      ["Still waiting", "waiting", 21_003],
    ]);
  });
});

describe("a name the source types in any capitals", () => {
  it("is one group whose count is the rows its name opens, whatever the spaces, commas and capitals", () => {
    const mixed = new DatabaseSync(":memory:");
    makeRecords(mixed);
    mixed.exec("DELETE FROM whd_cases");
    ["NEW  YORK", "NEW   YORK", "New York", "new york,", "new york ,", "Newark ,", "newark", "Boston"].forEach((city, i) =>
      mixed.prepare("INSERT INTO whd_cases (case_id, city) VALUES (?, ?)").run(`c${i}`, city));
    const read = (parts: Parameters<typeof ask>[1]) => {
      const plan = planRecords(ask("wage-hour-cases", parts), null, 1, 25, null);
      return mixed.prepare(plan.sql).all(...(plan.args as never[])) as Record<string, unknown>[];
    };
    const got = read({ group: ["city"] }) as { city: string; n: number }[];
    expect(got.map((r) => [r.city, r.n])).toEqual([["New York", 5], ["Newark", 2], ["Boston", 1]]);
    for (const { city, n } of got) expect(read({ filters: { city: [city] } })).toHaveLength(n);
    mixed.close();
  });

  it("finds a held visa however it's typed", () => {
    const held = new DatabaseSync(":memory:");
    makeRecords(held);
    held.exec("DELETE FROM reported_cases");
    ["H-1B", "H1B", "F-1 STEM OPT"].forEach((status, i) =>
      held.prepare("INSERT INTO reported_cases (nonimmigrant_status, listed, rowid) VALUES (?, 1, ?)").run(status, i + 1));
    const count = (typed: string) => {
      const plan = planRecords(ask("reported-cases", { filters: { status_held: [typed] } }), null, 1, 25, null);
      return held.prepare(plan.sql).all(...(plan.args as never[])).length;
    };
    expect(["H1B", "h-1b", "H-1B", "F1 STEM OPT"].map(count)).toEqual([2, 2, 2, 1]);
    held.close();
  });
});
