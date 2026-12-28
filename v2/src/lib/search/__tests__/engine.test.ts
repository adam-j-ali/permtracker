import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chipCountsOf, compareOf, facetsOf, MERGED_PAGE_MAX, searchCases, seriesOf, type Reader } from "../engine";
import { BROAD_WORDS, FACET_WORDS_MAX, GROUP_WORDS_MAX, planList, sortRefusal, tablesFor, type IndexTable } from "../plan";
import { DEFAULT_SORT, EMPTY_QUERY, SORTS, type SearchQuery } from "../query";
import { LCA_ROWS, makeIndex, RECEIPT_ROWS, ROWS } from "./fixture";

/**
 * The engine over two databases, the way the site has them (LCAs apart), checked against one database holding every
 * case: whatever the sort, filter or page, the merged answer is the one a single table gives.
 */

let main: DatabaseSync;
let lca: DatabaseSync;
let whole: DatabaseSync;
const reads: IndexTable[] = [];

beforeAll(() => {
  main = new DatabaseSync(":memory:");
  lca = new DatabaseSync(":memory:");
  whole = new DatabaseSync(":memory:");
  makeIndex(main, [
    { table: "case_search", rows: ROWS },
    { table: "uscis_search", rows: RECEIPT_ROWS },
  ]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
  // The reference: every case in one table, so SQL alone gives the order the merge must match.
  makeIndex(whole, [{ table: "case_search", rows: [...ROWS, ...LCA_ROWS] }]);
});

afterAll(() => {
  main.close();
  lca.close();
  whole.close();
});

const split: Reader = async (sql, args, table) => {
  reads.push(table);
  return (table === "lca_search" ? lca : main).prepare(sql).all(...args) as Record<string, unknown>[];
};
/**
 * The reference: the search's own plan run once on the one table holding every DOL case, in the order the search lists
 * it (a receipt's own sort over DOL's cases alone keeps the default order, said in words).
 */
function inOneTable(asked: SearchQuery): string[] {
  const sorted = sortRefusal(asked.sort, tablesFor(asked)) ? { ...asked, sort: DEFAULT_SORT } : asked;
  const plan = planList(sorted, "case_search");
  return (whole.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
}

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const numbers = (rows: { case_number: string }[]) => rows.map((r) => r.case_number);

describe("searchCases across the two databases", () => {
  it("gives the same rows in the same order as one table, for every sort and page", async () => {
    for (const sort of SORTS) {
      for (const page of [1, 2, 3, 5]) {
        const asked = q({ sort, page, per: 3 });
        const merged = await searchCases(asked, split);
        expect(numbers(merged.rows), `${sort} page ${page}`).toEqual(inOneTable(asked));
        expect(merged.total).toBe(11);
      }
    }
  });

  it("filters the same way in both databases", async () => {
    const asked = q({ states: ["CA"], sort: "wage-desc" });
    const merged = await searchCases(asked, split);
    expect(numbers(merged.rows)).toEqual([
      "G-100-26120-000010",
      "I-200-26100-000011",
      "G-100-26045-000001",
      "P-100-26050-000004",
      "G-100-26100-000002",
    ]);
    expect(merged.total).toBe(5);
  });

  it("reads only the LCA database for LCAs, and only the main one for the rest", async () => {
    reads.length = 0;
    await searchCases(q({ programs: ["lca"] }), split);
    expect([...new Set(reads)]).toEqual(["lca_search"]);
    reads.length = 0;
    await searchCases(q({ programs: ["perm", "pwd"] }), split);
    expect([...new Set(reads)]).toEqual(["case_search"]);
  });

  it("stops a search across both databases at its deepest page, and says so", async () => {
    const deep = await searchCases(q({ page: MERGED_PAGE_MAX + 5, per: 1 }), split);
    expect(deep.page).toBe(MERGED_PAGE_MAX);
    expect(deep.refused.join(" ")).toMatch(/pick a program/);
    // One program pages as deep as it likes.
    expect((await searchCases(q({ programs: ["perm"], page: MERGED_PAGE_MAX + 5, per: 1 }), split)).page).toBe(MERGED_PAGE_MAX + 5);
  });

  // Dec 2 2026, live: "amazon" matches 67,297 cases in all, so it read as broad and walked the dates. With PERM that
  // walk was right (42,902 match, 0.4 s); with H-2A, where none match, it read the whole index (55 s). A broad name
  // with any other filter is counted with that filter first (the list needs that count anyway): a few are fetched.
  const fake = (wordsMatch: number, filtered: number, seen: string[]): Reader => async (sql) => {
    seen.push(sql);
    if (/^SELECT COUNT\(\*\) AS n FROM case_search_text WHERE case_search_text MATCH \?$/.test(sql)) return [{ n: wordsMatch }];
    if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM case_search_text WHERE case_search_text MATCH \? LIMIT (\d+)\)$/.test(sql)) {
      return [{ n: Math.min(wordsMatch, Number(/LIMIT (\d+)/.exec(sql)![1])) }];
    }
    if (/^SELECT COUNT\(\*\) AS n FROM case_search(_text AS t)? /.test(sql)) return [{ n: filtered }];
    // An employer still filing: its newest days fill the page.
    if (sql.includes("'-90 days'")) return [{ n: 1000 }];
    return [];
  };
  const listSql = (seen: string[]) => seen.find((s) => s.startsWith("SELECT * FROM case_search"))!;
  const counts = (seen: string[]) => seen.filter((s) => /^SELECT COUNT\(\*\) AS n FROM case_search(_text AS t)? /.test(s)).length;

  it("reads the few through the other filter's index when a broad name and that filter leave few, counting once", async () => {
    const seen: string[] = [];
    const got = await searchCases(q({ text: "acme", programs: ["h2a"] }), fake(5000, 7, seen));
    expect(got.total).toBe(7);
    // The words test each case; the program's index leads (unmarked), so nothing walks the dates.
    expect(listSql(seen)).toMatch(/\+rowid IN \(SELECT rowid FROM case_search_text/);
    expect(listSql(seen)).toMatch(/[^+]program IN/);
    expect(listSql(seen)).not.toMatch(/\+program/);
    expect(counts(seen)).toBe(1);
  });

  it("walks the dates with the program marked when a broad name and its filters still leave many", async () => {
    const seen: string[] = [];
    const got = await searchCases(q({ text: "acme", programs: ["perm"] }), fake(5000, 4000, seen));
    expect(got.total).toBe(4000);
    expect(listSql(seen)).toMatch(/\+rowid IN \(SELECT rowid FROM case_search_text/);
    expect(listSql(seen)).toMatch(/\+program IN/);
    expect(listSql(seen)).toMatch(/ORDER BY filed_on DESC/);
    expect(counts(seen)).toBe(1);
  });

  // Dec 28 2026, live: a name whose cases were all old walked years of newer LCAs before its first, past the 20 s limit.
  it("lists a common name's old cases by their own filing days, page for page as the walk lists them", async () => {
    const seen: string[] = [];
    let recent = 0;
    const broad: Reader = async (sql, args, table) => {
      seen.push(sql);
      if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM \w+_text /.test(sql)) return [{ n: 5000 }];
      if (sql.includes("'-90 days'")) return [{ n: recent }];
      return split(sql, args, table);
    };
    for (const over of [{ text: "acme" }, { text: "engineer" }, { text: "engineer", programs: ["perm" as const] }]) {
      for (const page of [1, 2, 3]) {
        const asked = q({ ...over, page, per: 2 });
        recent = 0;
        const byDay = await searchCases(asked, broad);
        recent = 1000;
        const walked = await searchCases(asked, broad);
        expect(numbers(byDay.rows), JSON.stringify([over, page])).toEqual(numbers(walked.rows));
      }
    }
    expect(seen.some((s) => s.includes("COALESCE(g.filed, 0) >= ?"))).toBe(true);
    // Until the search file holds the filing days, the walk stays the way in.
    seen.length = 0;
    recent = 0;
    await searchCases(q({ text: "engineer" }), broad, { case_search: new Set(), lca_search: new Set() });
    expect(seen.some((s) => s.includes("g.filed"))).toBe(false);
  });

  it("counts a range of one date from the daily counts, the same as counting its cases", () => {
    const ranges: Partial<SearchQuery>[] = [
      { filedFrom: "2026-02-01" },
      { filedFrom: "2026-01-15", filedTo: "2026-05-10", programs: ["perm"] },
      { decidedTo: "2026-10-01", groups: ["approved", "denied"] },
    ];
    for (const range of ranges) {
      const plan = planList(q({ ...range, per: 100 }), "case_search");
      const counted = main.prepare(plan.countSql).get(...plan.countArgs) as { n: number };
      expect(plan.countSql).toContain("case_search_daily");
      expect(counted.n, JSON.stringify(range)).toBe(main.prepare(plan.sql).all(...plan.args).length);
      expect(counted.n, JSON.stringify(range)).toBeGreaterThan(0);
    }
  });

  it("lists a first letter's few cases by their own filing days, page for page as the walk lists them", async () => {
    const none = { case_search: new Set<string>(), lca_search: new Set<string>() };
    for (const over of [{ letters: ["A"] }, { letters: ["A", "B"], groups: ["approved" as const] }, { letters: ["G", "#"], programs: ["perm" as const] }]) {
      for (const page of [1, 2, 3]) {
        const asked = q({ ...over, page, per: 2 });
        const seen: string[] = [];
        const byDay = await searchCases(asked, (sql, args, table) => (seen.push(sql), split(sql, args, table)));
        const walked = await searchCases(asked, split, none);
        expect(byDay, JSON.stringify([over, page])).toEqual(walked);
        if (walked.rows.length) expect(seen.some((s) => s.includes("COALESCE(g.filed, 0) >= ?")), JSON.stringify([over, page])).toBe(true);
      }
    }
  });

  it("reads a program filter that holds every row of its table as no filter (the LCA table holds LCAs alone)", async () => {
    // Dec 2 2026, live: "infosys" in LCAs counted itself through the program index, every LCA read (7.4 s).
    const seen: string[] = [];
    const lcaFake: Reader = async (sql) => {
      seen.push(sql);
      if (/^SELECT COUNT\(\*\) AS n FROM lca_search_text WHERE lca_search_text MATCH \?$/.test(sql)) return [{ n: 5000 }];
      if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM lca_search_text WHERE lca_search_text MATCH \? LIMIT (\d+)\)$/.test(sql)) return [{ n: Math.min(5000, Number(/LIMIT (\d+)/.exec(sql)![1])) }];
      return [];
    };
    await searchCases(q({ text: "acme", programs: ["lca"] }), lcaFake);
    const list = seen.find((s) => s.startsWith("SELECT * FROM lca_search"))!;
    expect(list).not.toMatch(/program IN/);
    expect(seen.some((s) => /^SELECT COUNT\(\*\) AS n FROM lca_search /.test(s) && /program IN/.test(s))).toBe(false);
  });

  it("sends a case number straight to its case in whichever database holds it", async () => {
    const lcaHit = await searchCases(q({ text: "I-200-26100-000011" }), split);
    expect(lcaHit.direct).toEqual({ caseNumber: "I-200-26100-000011", kind: "dol" });
    expect(numbers(lcaHit.rows)).toEqual(["I-200-26100-000011"]);
  });

  it("an empty answer is a total of 0, not an error", async () => {
    const none = await searchCases(q({ employers: ["nobody"] }), split);
    expect(none.rows).toEqual([]);
    expect(none.total).toBe(0);
  });
});

describe("a list of case numbers across the two databases (Dec 2 2026)", () => {
  // Two LCAs and three PERM cases, given in no particular order.
  const LISTED = ["I-200-26150-000012", "G-100-26045-000001", "I-200-26100-000011", "G-100-26101-000003", "A-23043-00641"];
  /** The reference: every case in one table in the search's order, kept to the listed ones, then paged. */
  function listedInOneTable(asked: SearchQuery): string[] {
    const all = inOneTable({ ...asked, numbers: null, page: 1, per: 100 }).filter((n) => asked.numbers!.includes(n));
    return all.slice((asked.page - 1) * asked.per, asked.page * asked.per);
  }

  it("reads both databases for a list mixing LCAs and PERM cases, merged in the search's order, for every sort and page", async () => {
    for (const sort of SORTS) {
      for (const page of [1, 2, 3]) {
        // Arrange
        const asked = q({ numbers: LISTED, sort, page, per: 2 });

        // Act
        const merged = await searchCases(asked, split);

        // Assert
        expect(numbers(merged.rows), `${sort} page ${page}`).toEqual(listedInOneTable(asked));
        expect(merged.total).toBe(5);
        expect(merged.tables).toEqual(["case_search", "lca_search"]);
      }
    }
  });

  it("reads only the database holding the numbers when they're all in one", async () => {
    reads.length = 0;
    const got = await searchCases(q({ numbers: ["G-100-26045-000001", "P-100-26050-000004"] }), split);
    expect([...new Set(reads)]).toEqual(["case_search"]);
    expect(numbers(got.rows)).toEqual(["P-100-26050-000004", "G-100-26045-000001"]);
  });

  it("narrows the list by every other filter: a status keeps the listed cases that hold it, in both databases", async () => {
    const got = await searchCases(q({ numbers: LISTED, groups: ["withdrawn", "denied"] }), split);
    expect(numbers(got.rows)).toEqual(["I-200-26150-000012", "G-100-26101-000003"]);
    expect(got.total).toBe(2);
  });

  it("a page past the end is empty, with the list's total, and a merged list pages to its end without the depth cap", async () => {
    const past = await searchCases(q({ numbers: LISTED, page: 3, per: 25 }), split);
    expect(past.rows).toEqual([]);
    expect(past.total).toBe(5);
    const deep = await searchCases(q({ numbers: LISTED, page: MERGED_PAGE_MAX + 5, per: 1 }), split);
    expect(deep.page).toBe(MERGED_PAGE_MAX + 5);
    expect(deep.refused.join(" ")).not.toMatch(/pick a program/);
  });

  it("an empty list matches no case, never every case", async () => {
    const none = await searchCases(q({ numbers: [] }), split);
    expect(none.rows).toEqual([]);
    expect(none.total).toBe(0);
  });

  it("names the listed numbers no record holds, and lists the rest", async () => {
    const got = await searchCases(q({ numbers: ["G-100-26045-000001", "G-100-99999-999999", "I-200-99999-999999"] }), split);
    expect(numbers(got.rows)).toEqual(["G-100-26045-000001"]);
    expect(got.refused).toEqual([
      "2 of the 3 case numbers aren't among the cases this search holds, so they aren't listed: G-100-99999-999999, I-200-99999-999999",
    ]);
    const one = await searchCases(q({ numbers: ["G-100-26045-000001", "G-100-99999-999999"] }), split);
    expect(one.refused).toEqual(["G-100-99999-999999 isn't among the cases this search holds, so it isn't listed"]);
  });

  it("a case number typed as the words still opens that case, the list left unread", async () => {
    const got = await searchCases(q({ text: "G-100-26045-000001", numbers: ["G-100-99999-999999", "G-100-26101-000003"] }), split);
    expect(got.direct).toEqual({ caseNumber: "G-100-26045-000001", kind: "dol" });
    expect(numbers(got.rows)).toEqual(["G-100-26045-000001"]);
    expect(got.refused).toEqual([]);
  });

  it("a number filtered out by another filter isn't named as missing", async () => {
    const got = await searchCases(q({ numbers: ["G-100-26045-000001", "I-200-26100-000011"], programs: ["perm"] }), split);
    expect(numbers(got.rows)).toEqual(["G-100-26045-000001"]);
    expect(got.refused).toEqual([]);
  });

  it("counts by status and period over the list, in both databases", async () => {
    const statuses = await facetsOf(q({ numbers: LISTED }), "status_group", split);
    expect(statuses).toEqual([
      { value: "approved", n: 3 },
      { value: "denied", n: 1 },
      { value: "withdrawn", n: 1 },
    ]);
    const points = await seriesOf(q({ numbers: LISTED }), "year", "filed", split, "2026-12-01");
    expect(points.map((p) => [p.label, p.total])).toEqual([
      ["2023", 1],
      ["2024", 0],
      ["2025", 0],
      ["2026", 4],
    ]);
  });
});

describe("seriesOf", () => {
  it("fills every month of the range, zeros included, adds both databases and marks the month in progress", async () => {
    const points = await seriesOf(q({ filedFrom: "2026-02-01", filedTo: "2026-06-30" }), "month", "filed", split, "2026-06-15");
    expect(points.map((p) => [p.label, p.total, p.current])).toEqual([
      ["Feb 2026", 2, false],
      ["Mar 2026", 1, false],
      ["Apr 2026", 4, false],
      ["May 2026", 1, false],
      ["Jun 2026", 0, true],
    ]);
    // April: PERM 02 waiting, 03 denied, 10 approved, the LCA approved.
    expect(points[2]!.counts).toMatchObject({ approved: 2, denied: 1, waiting: 1 });
  });

  it("without a range, runs from the first period with cases to the last, never past today", async () => {
    const points = await seriesOf(q({ programs: ["perm"] }), "year", "decided", split, "2026-12-01");
    expect(points.map((p) => [p.label, p.total])).toEqual([
      ["2023", 1],
      ["2024", 0],
      ["2025", 0],
      ["2026", 4],
    ]);
  });

  it("is empty when nothing matches", async () => {
    expect(await seriesOf(q({ employers: ["nobody"] }), "month", "filed", split, "2026-12-01")).toEqual([]);
  });
});

describe("facetsOf", () => {
  it("adds each value's count from both databases, biggest first", async () => {
    const states = await facetsOf(q({}), "state", split);
    expect(states[0]).toEqual({ value: "CA", n: 5 });
    expect(states.find((s) => s.value === "WA")).toEqual({ value: "WA", n: 1 });
  });
});

describe("compareOf", () => {
  it("a finished month against the month before it, by filing date, each status and the total with its change", async () => {
    const c = await compareOf(q({}), { preset: "previous", grain: "month", lens: "filed", focus: "2026-04-01" }, split, "2026-12-01");
    expect(c.label).toBe("Apr 2026 vs Mar 2026");
    expect(c.toDate).toBe(false);
    // April: PERM 02 waiting, 03 denied, 10 approved, the LCA approved. March: the H-2A. (Receipts are read only when
    // picked, in their own table.)
    expect(c.base).toMatchObject({ label: "Apr 2026", total: 4, counts: { approved: 2, denied: 1, waiting: 1 } });
    expect(c.against).toMatchObject({ label: "Mar 2026", total: 1, counts: { approved: 1 } });
    expect(c.change.total).toEqual({ delta: 3, pct: 300, direction: "up" });
    expect(c.change.byGroup.approved).toEqual({ delta: 1, pct: 100, direction: "up" });
    expect(c.change.byGroup.denied.pct).toBeNull();
  });

  it("keeps every other filter, and a period in progress is read to the same day in both", async () => {
    const c = await compareOf(q({ programs: ["perm"] }), { preset: "previous", grain: "month", lens: "filed", focus: null }, split, "2026-04-15");
    expect(c.toDate).toBe(true);
    expect([c.base.period.start, c.base.period.end, c.against.period.start, c.against.period.end]).toEqual([
      "2026-04-01",
      "2026-04-15",
      "2026-03-01",
      "2026-03-15",
    ]);
    expect(c.base.total).toBe(2);
    expect(c.against.total).toBe(0);
    expect(c.change.total.pct).toBeNull();
  });

  it("by decision date, against the same month a year earlier", async () => {
    const c = await compareOf(q({}), { preset: "last-year", grain: "month", lens: "decided", focus: "2026-11-01" }, split, "2026-12-01");
    expect(c.base).toMatchObject({ total: 2, counts: { approved: 1, denied: 1 } });
    expect(c.against.label).toBe("Nov 2025");
    expect(c.against.total).toBe(0);
  });

  it("only the statuses asked for count, and the search's own range bounds both periods", async () => {
    const approved = await compareOf(q({ groups: ["approved"] }), { preset: "previous", grain: "month", lens: "filed", focus: "2026-04-01" }, split, "2026-12-01");
    expect(approved.base.total).toBe(2);
    expect(approved.base.counts.waiting).toBe(0);
    const late = await compareOf(q({ filedFrom: "2026-04-15" }), { preset: "previous", grain: "month", lens: "filed", focus: "2026-04-01" }, split, "2026-12-01");
    expect(late.base.total).toBe(1);
    expect(late.against.total).toBe(0);
  });

  it("a cohort: a filing month against the one before, each read as it stood the same number of days in", async () => {
    const c = await compareOf(q({}), { preset: "cohort", grain: "month", lens: "decided", focus: "2026-04-01" }, split, "2026-05-20");
    expect(c.lens).toBe("filed");
    expect(c.base.asOf).toBe("2026-05-20");
    expect(c.against.asOf).toBe("2026-04-19");
    // By May 20 only April's LCA was decided; the rest were waiting then, whatever happened later.
    expect(c.base).toMatchObject({ total: 4, counts: { approved: 1, waiting: 3, denied: 0 } });
    // March's H-2A was decided Apr 1, inside its 49 days.
    expect(c.against).toMatchObject({ total: 1, counts: { approved: 1, waiting: 0 } });
    expect(c.label).toMatch(/49 days/);
  });

  it("refuses a period that hasn't started", async () => {
    await expect(
      compareOf(q({}), { preset: "previous", grain: "month", lens: "filed", focus: "2027-01-01" }, split, "2026-12-01"),
    ).rejects.toThrow(/hasn't started/);
  });
});

describe("chip counts for a common word (Dec 8 2026)", () => {
  // Live, Dec 8 2026: LCAs by status over a word's matches took 3.1 s for 3,404 matches, 8.5 s for 18,290 and past
  // 25 s for 109,598, each match a read into the 13 GB index; 220 such chips hit the 20 s limit in a day.
  const words = (matches: number, seen: string[]): Reader => async (sql) => {
    seen.push(sql);
    if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM \w+_text WHERE \w+_text MATCH \? LIMIT \d+\)$/.test(sql)) {
      const cap = Number(/LIMIT (\d+)/.exec(sql)![1]);
      return [{ n: Math.min(matches, cap) }];
    }
    if (/AS value, COUNT\(\*\) AS n/.test(sql)) return [{ value: "approved", n: 3 }];
    return [];
  };

  it("leaves the state chips uncounted past FACET_WORDS_MAX and the status chips past GROUP_WORDS_MAX, without grouping them", async () => {
    // Arrange
    const seen: string[] = [];
    // Act
    const states = await chipCountsOf(q({ text: "software", programs: ["lca"] }), "state", words(FACET_WORDS_MAX + 1, seen));
    const statuses = await chipCountsOf(q({ text: "software", programs: ["lca"] }), "status_group", words(GROUP_WORDS_MAX + 1, seen));
    // Assert
    expect([states, statuses]).toEqual([null, null]);
    expect(seen.some((s) => /AS value, COUNT\(\*\)/.test(s))).toBe(false);
  });

  it("counts them as before for a word under the line, for the program chip, or with another filter that narrows", async () => {
    expect(await chipCountsOf(q({ text: "netflix", programs: ["lca"] }), "status_group", words(3404, []))).toEqual([{ value: "approved", n: 3 }]);
    expect(await chipCountsOf(q({ text: "software", programs: ["lca"] }), "status_group", words(FACET_WORDS_MAX + 1, []))).not.toBeNull();
    expect(await chipCountsOf(q({ text: "software", programs: ["lca"] }), "program", words(GROUP_WORDS_MAX + 1, []))).not.toBeNull();
    expect(await chipCountsOf(q({ text: "software", programs: ["lca"], states: ["CA"] }), "status_group", words(FACET_WORDS_MAX + 1, []))).not.toBeNull();
  });

  // Live, Dec 8 2026: a word's prefix ("software"*) builds its whole match list before the first row (FTS5 without a
  // prefix index), 1.9 s even counting to 2,001; the exact word streams, 0.06 s for two. The exact matches are a part
  // of the prefix's, so an exact count over the line settles it: broad, and the prefix count is never read.
  const exactFirst = (exact: number, prefix: number, args: string[]): Reader => async (sql, a) => {
    if (/^SELECT COUNT\(\*\) AS n FROM \(SELECT 1 FROM \w+_text WHERE \w+_text MATCH \? LIMIT \d+\)$/.test(sql)) {
      const words = String(a?.[0]);
      args.push(words);
      const cap = Number(/LIMIT (\d+)/.exec(sql)![1]);
      return [{ n: Math.min(words.includes("*") ? prefix : exact, cap) }];
    }
    if (/AS value, COUNT\(\*\) AS n/.test(sql)) return [{ value: "approved", n: 3 }];
    return [];
  };

  it("settles a broad word by its exact count, never reading the prefix count", async () => {
    // Arrange
    const args: string[] = [];
    // Act
    const chips = await chipCountsOf(q({ text: "software engineer", programs: ["lca"] }), "state", exactFirst(400_000, 500_000, args));
    // Assert
    expect(chips).toBeNull();
    expect(args).toEqual(['"software" "engineer"']);
  });

  it("reads the prefix count when the exact words are under the line, so a partly typed word still counts", async () => {
    // Arrange
    const args: string[] = [];
    // Act
    const chips = await chipCountsOf(q({ text: "eng", programs: ["lca"] }), "state", exactFirst(12, FACET_WORDS_MAX + 1, args));
    // Assert
    expect(chips).toBeNull();
    expect(args).toEqual(['"eng"', '"eng"*']);
  });

  it("keeps a narrow word narrow when both counts are under the line", async () => {
    const args: string[] = [];
    expect(await chipCountsOf(q({ text: "netflix", programs: ["lca"] }), "status_group", exactFirst(3404, 3410, args))).toEqual([
      { value: "approved", n: 3 },
    ]);
    expect(args).toEqual(['"netflix"', '"netflix"*']);
  });

  it("tells a broad word from a narrow one by counting at most one past the line", async () => {
    const seen: string[] = [];
    await searchCases(q({ text: "software" }), words(500_000, seen));
    const checks = seen.filter((s) => /LIMIT \d+\)$/.test(s));
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.every((s) => s.endsWith(`LIMIT ${BROAD_WORDS + 1})`))).toBe(true);
  });
});

describe("chipCountsWithin", () => {
  it("shows the chips uncounted when a count runs past its budget, and lets any other failure through", async () => {
    const { chipCountsWithin } = await import("../engine");
    const { LocalDeadlineError } = await import("@/lib/db/localReads");
    const slow: Reader = async () => {
      throw new LocalDeadlineError("database query deadline (6000ms, local read ran 6.0 s after waiting 0.0 s): SELECT ...");
    };
    expect(await chipCountsWithin(q({ programs: ["lca"] }), "status_group", slow)).toBeNull();
    const broken: Reader = async () => {
      throw new Error("no such table: lca_search");
    };
    await expect(chipCountsWithin(q({ programs: ["lca"] }), "status_group", broken)).rejects.toThrow("no such table");
  });
});
