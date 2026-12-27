import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import codes from "../../../../scripts/data/search_codes.json";
import { chipCountsOf, searchCases, type Reader } from "../engine";
import { countIn, planFacets, planList, planWordList, wordsInSlim, type FacetField } from "../plan";
import { EMPTY_QUERY, PROGRAMS, STATUS_GROUPS, type SearchQuery, type Sort } from "../query";
import { makeIndex, type Row } from "./fixture";

/**
 * The slim and counts tables (Dec 27 2026) against the cases themselves: whatever the words, filters, order and page,
 * reading through them gives the rows and the counts that reading every case gives. `NOTHING_BUILT` is the planner's
 * own way of reading the cases, before either table is there.
 */

const NOTHING_BUILT: ReadonlySet<string> = new Set();
const CASES = 400;
let db: DatabaseSync;

/** Cases that share days (a page ends inside one), some with no filing or decision day, worksite, occupation or visa. */
const rowsOf = (): Row[] =>
  Array.from({ length: CASES }, (_, i) => {
    const group = STATUS_GROUPS[i % 5]!;
    const day = (n: number) => `2026-0${1 + (n % 3)}-${String(1 + (n % 9)).padStart(2, "0")}`;
    return {
      program: (["perm", "pwd", "h2a", "cw1"] as const)[i % 4]!,
      case_number: `G-100-26${String(i % 90).padStart(3, "0")}-${String(900_000 - i * 37).padStart(6, "0")}`,
      status_group: group,
      filed_on: i % 23 === 0 ? null : day(i),
      decided_on: group === "waiting" ? null : day(i + 4),
      employer: i % 2 ? "Acme Corp" : "Beta LLC",
      employer_slug: i % 2 ? "acme-corp" : "beta-llc",
      job_title: i % 3 ? "Software Engineer" : "Farm Worker",
      state: i % 7 === 0 ? null : (["CA", "TX", "NOT IN USA"] as const)[i % 3]!,
      soc_group: i % 11 === 0 ? null : (["15-1252", "45-2092", "11-1021"] as const)[i % 3]!,
      visa_class: i % 5 === 0 ? null : (["PERM", "H-1B"] as const)[i % 2]!,
      sources: "live",
    };
  });

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  makeIndex(db, [{ table: "case_search", rows: rowsOf() }]);
});
afterAll(() => db.close());

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, per: 25, ...over });
const read = (plan: { sql: string; args: unknown[] }) => db.prepare(plan.sql).all(...(plan.args as string[])) as Record<string, unknown>[];
const total = (plan: ReturnType<typeof planList>, asked: SearchQuery) => countIn(plan, asked, read({ sql: plan.countSql, args: plan.countArgs }));

const WITHHELD = { employer: { slugs: ["beta-llc"], names: [] }, attorney: { slugs: [], names: [] } } as unknown as SearchQuery["withheld"];
const FILTERS: Partial<SearchQuery>[] = [
  {},
  { programs: ["perm"] },
  { programs: ["perm", "cw1"], groups: ["approved", "waiting"] },
  { filedFrom: "2026-01-03", filedTo: "2026-02-05" },
  { decidedFrom: "2026-02-01", programs: ["pwd", "perm"] },
  { states: ["CA", "NOT IN USA"], socs: ["15-1252"] },
  { visas: ["h-1b"], groups: ["denied"] },
  { withheld: WITHHELD },
];
const SORTS: Sort[] = ["filed-desc", "filed-asc", "decided-desc", "decided-asc"];

describe("the slim table's numbers", () => {
  it("has one for every program DOL's cases have and every status group", () => {
    expect(Object.keys(codes.program).sort()).toEqual(PROGRAMS.filter((p) => p !== "uscis").sort());
    expect(Object.keys(codes.status_group).sort()).toEqual([...STATUS_GROUPS].sort());
  });
});

describe("a search of words read through the slim table", () => {
  it("lists and counts the same cases, in the same order, as reading every case", () => {
    for (const text of ["acme", "engineer", "beta worker", "nobody"]) {
      for (const filters of FILTERS) {
        for (const sort of SORTS) {
          for (const page of [1, 2, 7, 90]) {
            const asked = q({ text, sort, page, ...filters });
            const slim = planWordList(asked, "case_search");
            const whole = planList(asked, "case_search", false, false, false, false, NOTHING_BUILT);
            const said = JSON.stringify({ text, filters, sort, page });
            expect(whole.countSql, said).not.toMatch(/_slim/);
            expect(read(slim), said).toEqual(read(whole));
            expect(total(slim, asked), said).toBe(total(whole, asked));
            expect(slim.refused, said).toEqual(whole.refused);
          }
        }
      }
    }
  });

  it("counts every chip as reading every case does", async () => {
    const reader: Reader = async (sql, args) => read({ sql, args });
    for (const filters of FILTERS) {
      for (const field of ["program", "status_group", "state", "soc_group", "visa_class"] as FacetField[]) {
        const asked = q({ text: "engineer", ...filters });
        const chips = await chipCountsOf(asked, field, reader);
        const whole = await chipCountsOf(asked, field, reader, { case_search: NOTHING_BUILT, lca_search: NOTHING_BUILT });
        expect(planFacets(asked, field, "case_search").sql).toMatch(/_slim/);
        expect(chips, JSON.stringify({ field, filters })).toEqual(whole);
      }
    }
  });

  it("opens only the page's own days, and leaves a filter it doesn't hold to the cases", async () => {
    const opened: string[] = [];
    const reader: Reader = async (sql, args) => (opened.push(sql), read({ sql, args }));
    await searchCases(q({ text: "engineer", programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-12-31" }), reader);
    expect(opened.some((sql) => /FROM case_search WHERE/.test(sql))).toBe(false);
    for (const other of [{ wageMin: 1 }, { employers: ["acme-corp"] }, { statuses: ["CERTIFIED"] }, { letters: ["A"] }, { sources: ["live"] }] as Partial<SearchQuery>[]) {
      expect(wordsInSlim(q({ text: "engineer", ...other }), "case_search"), JSON.stringify(other)).toBe(false);
    }
    expect(wordsInSlim(q({ text: "engineer" }), "case_search", NOTHING_BUILT)).toBe(false);
  });

  it("answers a search page's list, program chips and status chips from one count", async () => {
    const counts: string[] = [];
    const reader: Reader = async (sql, args, _table, options) => (options?.kept && /GROUP BY 1, 2$/.test(sql) ? counts.push(JSON.stringify([sql, args])) : 0, read({ sql, args }));
    const asked = q({ text: "engineer", programs: ["perm"], groups: ["approved"] });
    await searchCases(asked, reader);
    await chipCountsOf(asked, "program", reader);
    await chipCountsOf(asked, "status_group", reader);
    // The LCAs' half is asked for the program chips alone, since the list and the statuses are PERM's.
    expect(new Set(counts.filter((c) => c.includes("case_search_text"))).size).toBe(1);
  });
});

describe("a search the counts table holds", () => {
  it("counts a visa's cases, and its chips, as reading every case does", () => {
    for (const filters of [{ visas: ["PERM"] }, { visas: ["PERM", "H-1B"], programs: ["pwd"] }, { visas: ["H-1B"], groups: ["approved"] }] as Partial<SearchQuery>[]) {
      const asked = q(filters);
      const plan = planList(asked, "case_search");
      const whole = planList(asked, "case_search", false, false, false, false, NOTHING_BUILT);
      expect(plan.countSql).toMatch(/case_search_counts/);
      expect(whole.countSql).not.toMatch(/case_search_counts/);
      expect(total(plan, asked)).toBe(total(whole, asked));
      for (const field of ["program", "status_group", "visa_class"] as FacetField[]) {
        const chips = planFacets(asked, field, "case_search");
        expect(chips.sql).toMatch(/case_search_counts/);
        expect(read(chips)).toEqual(read(planFacets(asked, field, "case_search", NOTHING_BUILT)));
      }
    }
  });
});
