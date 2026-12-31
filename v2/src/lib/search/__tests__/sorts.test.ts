import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import doc from "../../../../scripts/data/search_sort_indexes.json";
import { compareRows, searchCases, SORT_FETCH_MAX, SORT_WALK_FROM, type Reader, type SearchRow } from "../engine";
import { bySortIndex, planList, sortedHere, sortExpression, sortKeyOf, type IndexTable } from "../plan";
import { PACKED_RECEIPTS } from "../receipts";
import { EMPTY_QUERY, keepSortFitting, parseSearch, searchToParams, SORTS, type SearchQuery, type Sort } from "../query";
import { sortIndexOf } from "../sortIndexes";
import { LCA_ROWS, makeIndex, makeSortIndexes, RECEIPT_ROWS, ROWS } from "./fixture";

/**
 * A sort on every column (Dec 9 2026): each one read through an index on its own column, never a page sorted in the
 * browser. What has to hold, for every sort, both ways, in each table: the cases lacking the column come last; the
 * walk of the sort's own index and the fetch-and-sort give the same rows in the same order on every page; that order is
 * the one engine.ts merges two tables by; and the walk's plan reads the index scripts/build_case_index.py makes.
 */

let main: DatabaseSync;
let lca: DatabaseSync;

beforeAll(() => {
  main = new DatabaseSync(":memory:");
  lca = new DatabaseSync(":memory:");
  makeIndex(main, [
    { table: "case_search", rows: ROWS },
    { table: "uscis_receipts", rows: RECEIPT_ROWS },
  ]);
  makeIndex(lca, [{ table: "lca_search", rows: LCA_ROWS }]);
  makeSortIndexes(main, "case_search");
  makeSortIndexes(main, "uscis_receipts");
  makeSortIndexes(lca, "lca_search");
});

afterAll(() => {
  main.close();
  lca.close();
});

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const dbOf = (table: IndexTable) => (table === "lca_search" ? lca : main);
const rowsOf = (table: IndexTable, plan: { sql: string; args: (string | number)[] }) =>
  dbOf(table).prepare(plan.sql).all(...plan.args) as SearchRow[];
const ids = (rows: { case_number: string }[]) => rows.map((r) => r.case_number);
const short = (n: string) => n.slice(-2);
/** The tables each sort is read from here: DOL's main table for DOL's sorts and the receipts' for every sort. */
const TABLES: IndexTable[] = ["case_search", "uscis_receipts"];
/** A walk is only ever planned for a sort its own column reads (DOL's dates keep their own walks). */
const walked = (table: IndexTable, sort: Sort) => bySortIndex(q({ sort }), table);

describe("the index each sort walks", () => {
  it("is one the builder makes, its first column the sort's own expression", () => {
    // DOL's filing and decision dates walk their own indexes (walk_filed, walk_decided), made before these.
    for (const sort of SORTS) {
      for (const [table, shapes] of [["case_search", [...doc.dol, ...doc.case_search]], ["uscis_receipts", doc.receipts]] as const) {
        if (!sortedHere(sort, table) || !walked(table, sort) || sortKeyOf(sort) === "case") continue;
        const first = (cols: string) => cols.replace(/^\((.*)\), case_number.*$/, "$1").replace(/, (?:case_)?number.*$/, "");
        const has = shapes.some((s) => first(s.columns) === sortExpression(sort, table));
        expect(has, `${table} ${sort}`).toBe(true);
      }
    }
  });
});

describe("the index a walk needs built (sortIndexes.ts)", () => {
  it("is named for every sort a walk reads, as the builder names it, and none for a receipt's number", () => {
    for (const sort of SORTS) {
      for (const table of ["case_search", "lca_search", "uscis_receipts"] as const) {
        if (!walked(table, sort)) continue;
        const index = sortIndexOf(q({ sort }), table);
        const byNumber = table === "uscis_receipts" && (sortKeyOf(sort) === "case" || !sortedHere(sort, table));
        expect(index === null, `${table} ${sort}`).toBe(byNumber);
        if (index) {
          const made = (dbOf(table).prepare(`PRAGMA index_list(${table === "uscis_receipts" ? PACKED_RECEIPTS : table})`).all() as { name: string }[]).map((r) => r.name);
          expect(made, `${table} ${sort}`).toContain(index);
        }
      }
    }
  });
});

describe("every sort, both ways, in each table", () => {
  it("lists every case once, the ones lacking the column last either way, walked or fetched alike on every page", () => {
    for (const table of TABLES) {
      const all = ids(main.prepare(`SELECT case_number FROM ${table}`).all() as { case_number: string }[]).sort();
      for (const sort of SORTS) {
        const whole = ids(rowsOf(table, planList(q({ sort, per: 100 }), table)));
        expect([...whole].sort(), `${table} ${sort}`).toEqual(all);
        for (const page of [1, 2, 3, 4, 5]) {
          const asked = q({ sort, page, per: 2 });
          const fetched = ids(rowsOf(table, planList(asked, table)));
          const walk = ids(rowsOf(table, planList(asked, table, false, false, false, true)));
          expect(walk, `${table} ${sort} page ${page}`).toEqual(fetched);
          expect(fetched, `${table} ${sort} page ${page}`).toEqual(whole.slice((page - 1) * 2, page * 2));
        }
      }
    }
  });

  it("gives each table's own order exactly as the merge orders rows (compareRows)", () => {
    for (const table of [...TABLES, "lca_search"] as IndexTable[]) {
      for (const sort of SORTS) {
        const rows = rowsOf(table, planList(q({ sort, per: 100 }), table));
        const merged = [...rows].sort((a, b) => compareRows(sort, a, b));
        expect(ids(merged), `${table} ${sort}`).toEqual(ids(rows));
      }
    }
  });

  it("puts a worksite A to Z and Z to A, the case number breaking a tie, and a case with no worksite last both ways", () => {
    const perm = (sort: Sort) => ids(rowsOf("case_search", planList(q({ programs: ["perm"], sort }), "case_search"))).map(short);
    // CA: 01, 02, 10; NY: the older A-23043-00641 (41); TX: 03; no worksite: 09.
    expect(perm("state-asc")).toEqual(["01", "02", "10", "41", "03", "09"]);
    expect(perm("state-desc")).toEqual(["03", "41", "10", "02", "01", "09"]);
  });

  it("sorts a receipt by its form, USCIS's words, the day it last moved and its number", () => {
    const got = (sort: Sort) => ids(rowsOf("uscis_receipts", planList(q({ programs: ["uscis"], sort }), "uscis_receipts")));
    expect(got("form-asc")).toEqual(["EAC5512300003", "EAC5590000001", "EAC5590100002", "IOE0000000002", "IOE0000000003", "IOE0000000001", "LIN5590000007"]);
    expect(got("moved-desc")).toEqual(["IOE0000000002", "IOE0000000003", "EAC5590000001", "EAC5512300003", "LIN5590000007", "IOE0000000001", "EAC5590100002"]);
    expect(got("case-asc")).toEqual([...got("case-asc")].sort());
    // USCIS's words A to Z, whatever their capitals: approved, denied, received, then the request for evidence.
    expect(got("status-asc").slice(0, 3)).toEqual(["EAC5512300003", "EAC5590100002", "IOE0000000002"]);
    // The month received, newest first: April, March (two, the higher number first), then the earlier ones.
    expect(got("filed-desc").slice(0, 3)).toEqual(["IOE0000000001", "IOE0000000003", "IOE0000000002"]);
  });
});

describe("the plan a walk reads", () => {
  const shown = (db: DatabaseSync, plan: { sql: string; args: (string | number)[] }) =>
    db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" | ");

  it("walks the sort's own index, the program and status tested on each case it reads", () => {
    const names: Partial<Record<string, string>> = {
      status: "sort_status", employer: "sort_employer", job: "sort_job", occupation: "sort_soc", state: "sort_state",
      firm: "sort_firm", visa: "sort_visa", country: "sort_country", wage: "sort_wage", days: "sort_days", case: "sort_case",
      form: "sort_case", moved: "sort_case", received: "sort_case",
    };
    for (const sort of SORTS) {
      if (!walked("case_search", sort)) continue;
      const plan = planList(q({ programs: ["perm"], groups: ["approved"], sort }), "case_search", false, false, false, true);
      expect(shown(main, plan), sort).toContain(`case_search_${names[sortKeyOf(sort)]}`);
      expect(plan.sql, sort).toMatch(/\+program/);
    }
  });

  it("keeps every other filter off the walk's way in: a date range, a status word, a wage or an employer is a test on each case", () => {
    const plan = planList(
      q({ programs: ["perm"], filedFrom: "2026-01-01", statuses: ["CERTIFIED"], wageMin: 1, employers: ["acme-corp"], sort: "state-asc" }),
      "case_search",
      false,
      false,
      false,
      true,
    );
    for (const term of [/\+filed_on >= \?/, /\+status = \?/, /\+wage_yearly >= \?/, /\+employer_slug = \?/]) expect(plan.sql).toMatch(term);
    expect(shown(main, plan)).toContain("case_search_sort_state");
  });

  it("walks a receipt's own index for each of its sorts, and its number through the picked form's index", () => {
    const names: Partial<Record<string, string>> = { form: "form", status: "status", filed: "filed", decided: "decided", received: "received", moved: "moved" };
    for (const sort of SORTS) {
      const plan = planList(q({ programs: ["uscis"], forms: ["I-485"], sort }), "uscis_receipts", false, false, false, true);
      const name = names[sortKeyOf(sort)];
      expect(shown(main, plan), sort).toContain(`uscis_receipts_${name ?? "form"} `);
    }
    expect(shown(main, planList(q({ programs: ["uscis"], sort: "case-desc" }), "uscis_receipts", false, false, false, true))).toMatch(/\| SCAN p \|/);
  });

  it("reads one center's receipts from their own stretch of numbers, whatever the order", () => {
    for (const sort of SORTS.filter((s) => ["filed", "status", "form", "case"].includes(sortKeyOf(s)))) {
      for (const over of [{}, { forms: ["I-130"] }, { statuses: ["Case Was Approved"] }, { groups: ["approved"] as SearchQuery["groups"] }]) {
        const plan = planList(q({ programs: ["uscis"], centers: ["EAC"], sort, ...over }), "uscis_receipts", false, false, false, true);
        const reads = shown(main, plan).split(" | ").filter((line) => /^(SEARCH|SCAN) p\b/.test(line));
        expect(reads.length, sort).toBeGreaterThan(1);
        for (const line of reads) expect(line, `${sort} ${JSON.stringify(over)}`).toMatch(/number>\? AND number<\?|rowid|number=\?|PRIMARY KEY/);
        expect(reads.some((line) => /^SCAN/.test(line)), sort).toBe(false);
      }
    }
  });

  it("walks to the same receipts it would fetch and sort, for centers and blocks beside any other filter", () => {
    const places: Partial<SearchQuery>[] = [{}, { centers: ["EAC"] }, { centers: ["LIN"] }, { centers: ["IOE"] }, { centers: ["EAC", "LIN"] }, { centers: ["LIN", "IOE"] }, { blocks: ["EAC559"] }, { centers: ["EAC"], blocks: ["EAC55123", "IOE00"] }];
    const others: Partial<SearchQuery>[] = [{}, { groups: ["approved"] }, { groups: ["approved", "waiting"] }, { forms: ["I-130"] }, { forms: ["I-130", "I-485"] }, { statuses: ["Case Was Approved"] }, { statuses: ["Case Was Approved", "Case Was Denied"], forms: ["I-130"] }];
    let found = 0;
    for (const sort of SORTS.filter((s) => sortedHere(s, "uscis_receipts"))) {
      for (const place of places) {
        for (const other of others) {
          for (const page of [1, 2]) {
            const asked = q({ programs: ["uscis"], sort, per: 2, page, ...place, ...other });
            const walk = ids(rowsOf("uscis_receipts", planList(asked, "uscis_receipts", false, false, false, true)));
            expect(walk, `${sort} ${JSON.stringify([place, other, page])}`).toEqual(ids(rowsOf("uscis_receipts", planList(asked, "uscis_receipts"))));
            found += walk.length;
          }
        }
      }
    }
    expect(found).toBeGreaterThan(500);
  });

  it("fetches a few matches through their own filter and sorts them, the ones lacking the column last", () => {
    const plan = planList(q({ employers: ["acme-corp"], sort: "state-asc" }), "case_search");
    expect(plan.sql).toMatch(/ORDER BY state IS NULL, state ASC, case_number ASC/);
    expect(plan.sql).not.toMatch(/UNION ALL/);
  });
});

describe("the engine decides by the count", () => {
  /** A reader that answers a count of `n` and records every statement. */
  const fake = (n: number, seen: string[]): Reader => async (sql) => {
    seen.push(sql);
    return /COUNT|SUM\(n\)/.test(sql.slice(0, 40)) ? [{ n }] : [];
  };

  it(`walks the sort's index past ${SORT_WALK_FROM} matches the index can test, and fetches under it`, async () => {
    for (const [n, walks] of [[SORT_WALK_FROM + 1, true], [SORT_WALK_FROM, false]] as const) {
      const seen: string[] = [];
      await searchCases(q({ programs: ["perm"], sort: "state-asc" }), fake(n, seen));
      const list = seen.find((s) => /^(SELECT \* FROM|WITH first_part)/.test(s))!;
      expect(/UNION ALL/.test(list), String(n)).toBe(walks);
    }
  });

  it(`walks past ${SORT_FETCH_MAX} when a filter is one the walk must open each case to test`, async () => {
    for (const [n, walks] of [[SORT_FETCH_MAX + 1, true], [SORT_FETCH_MAX, false]] as const) {
      const seen: string[] = [];
      await searchCases(q({ programs: ["perm"], states: ["CA"], sort: "job-asc" }), fake(n, seen));
      const list = seen.find((s) => /^(SELECT \* FROM|WITH first_part)/.test(s))!;
      expect(/UNION ALL/.test(list), String(n)).toBe(walks);
    }
  });

  it("finds a block's receipts, or a range of days', through their own index however many, and walks the rest", async () => {
    const walks = async (asked: Partial<SearchQuery>) => {
      const seen: string[] = [];
      await searchCases(q({ programs: ["uscis"], sort: "status-asc", ...asked }), fake(SORT_FETCH_MAX + 1, seen));
      return seen.some((s) => /UNION ALL/.test(s));
    };
    expect(await walks({ blocks: ["IOE09"] })).toBe(false);
    expect(await walks({ groups: ["denied"], receivedFrom: "2023-01" })).toBe(false);
    expect(await walks({ groups: ["denied"] })).toBe(true);
  });

  it("keeps the default order, and says so, past the matches it can sort on the fly while the sort's own index isn't built", async () => {
    const asked = q({ programs: ["perm"], sort: "state-asc" });
    const list = (seen: string[]) => seen.find((s) => /^(SELECT \* FROM|WITH first_part)/.test(s))!;
    // Many: no walk of a missing index, no sort of every match.
    const many: string[] = [];
    const listed = await searchCases(asked, fake(SORT_WALK_FROM + 1, many), { case_search: new Set() });
    expect(list(many)).toMatch(/ORDER BY filed_on DESC/);
    expect(many.some((s) => /ORDER BY state/.test(s))).toBe(false);
    expect(listed.refused[0]).toMatch(/is being added to search, so it's listed newest first for now/);
    // Few: fetched and sorted, as before the index.
    const few: string[] = [];
    const sorted = await searchCases(asked, fake(SORT_WALK_FROM, few), { case_search: new Set() });
    expect(list(few)).toMatch(/ORDER BY state IS NULL, state ASC/);
    expect(sorted.refused.join(" ")).not.toMatch(/being added/);
    // Built: walked.
    const built: string[] = [];
    await searchCases(asked, fake(SORT_WALK_FROM + 1, built), { case_search: new Set(["case_search_sort_state"]) });
    expect(list(built)).toMatch(/UNION ALL/);
  });

  it("leaves DOL's filing and decision dates to their own rules", async () => {
    const seen: string[] = [];
    await searchCases(q({ programs: ["perm"] }), fake(5_000_000, seen));
    expect(seen.find((s) => /^(SELECT \* FROM|WITH first_part)/.test(s))).not.toMatch(/UNION ALL/);
  });
});

describe("DOL's cases and receipts in one list", () => {
  const split: Reader = async (sql, args, table) => dbOf(table).prepare(sql).all(...args) as Record<string, unknown>[];

  it("merges the two tables in the search's order, for every sort and page", async () => {
    for (const sort of SORTS) {
      const reference = [
        ...rowsOf("case_search", planList(q({ programs: ["perm", "uscis"], sort, per: 100 }), "case_search")),
        ...rowsOf("uscis_receipts", planList(q({ programs: ["perm", "uscis"], sort, per: 100 }), "uscis_receipts")),
      ].sort((a, b) => compareRows(sort, a, b));
      for (const page of [1, 2, 3, 6]) {
        const got = await searchCases(q({ programs: ["perm", "uscis"], sort, page, per: 2 }), split);
        expect(ids(got.rows), `${sort} page ${page}`).toEqual(ids(reference).slice((page - 1) * 2, page * 2));
        expect(got.total).toBe(13);
        expect(got.tables).toEqual(["case_search", "uscis_receipts"]);
      }
    }
  });

  it("says a receipt's sort over DOL's cases alone, and keeps the newest filing first", async () => {
    const got = await searchCases(q({ programs: ["perm"], sort: "form-asc" }), split);
    expect(got.refused[0]).toMatch(/USCIS receipt's, so DOL's cases are listed newest filing first/);
    expect(ids(got.rows)[0]).toBe("G-100-26200-000009");
    const receipts = await searchCases(q({ programs: ["uscis"], sort: "employer-asc" }), split);
    expect(receipts.refused[0]).toMatch(/no employer.*so the receipts are listed newest first/);
    expect(ids(receipts.rows)[0]).toBe("IOE0000000001");
  });
});

describe("the order a search is listed in when nobody picked one", () => {
  const parsed = (s: string) => parseSearch(new URLSearchParams(s)).query;

  it("is newest decision first for decision days alone, and newest filing first otherwise", () => {
    expect(parsed("programs=uscis&groups=approved&decided=2026-11").sort).toBe("decided-desc");
    expect(parsed("programs=uscis&groups=approved").sort).toBe("filed-desc");
    expect(parsed("decided=2026-11&filed_from=2026-01-01").sort).toBe("filed-desc");
  });

  it("stays out of the address, and a picked order stays in it", () => {
    expect(searchToParams(parsed("decided=2026-11")).get("sort")).toBeNull();
    expect(searchToParams(parsed("decided=2026-11&sort=filed-desc")).get("sort")).toBe("filed-desc");
  });

  it("follows the dates as they change until the reader picks one", () => {
    const all = parsed("programs=uscis");
    const month = keepSortFitting(all, { ...all, decidedFrom: "2026-11-01", decidedTo: "2026-11-30" });
    expect(month.sort).toBe("decided-desc");
    expect(keepSortFitting(month, { ...month, decidedFrom: null, decidedTo: null }).sort).toBe("filed-desc");
    const picked = { ...month, sort: "filed-desc" as const };
    expect(keepSortFitting(month, picked).sort).toBe("filed-desc");
    expect(keepSortFitting(picked, { ...picked, page: 2 }).sort).toBe("filed-desc");
  });
});
