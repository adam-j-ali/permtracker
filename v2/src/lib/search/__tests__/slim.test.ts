import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import codes from "../../../../scripts/data/search_codes.json";
import { chipCountsOf, searchCases, seriesOf, type Reader } from "../engine";
import { BROAD_ATTRS, planFacets, planList, slimLed, type FacetField, type SlimLead } from "../plan";
import { EMPTY_QUERY, PROGRAMS, STATUS_GROUPS, type SearchQuery, type Sort } from "../query";
import { makeIndex, type Row } from "./fixture";

/**
 * The slim, counts and daily tables (Dec 27 2026) against the cases themselves: whatever finds the cases, and whatever
 * the other filters, order and page, reading through them gives the rows and the counts that reading every case gives.
 */

/** The planner's own way of reading the cases, before any of the three is there. */
const NOTHING_BUILT = { case_search: new Set<string>(), lca_search: new Set<string>() };
/** Enough that a common visa, occupation, status or wage matches over BROAD_ATTRS, which is when the slim table is read whole. */
const CASES = 3000;
let db: DatabaseSync;

/** Cases that share days (a page ends inside one), some with no filing or decision day, worksite, occupation, visa, status or wage. */
const rowsOf = (): Row[] =>
  Array.from({ length: CASES }, (_, i) => {
    const group = STATUS_GROUPS[i % 5]!;
    const day = (n: number) => `202${4 + (n % 3)}-0${1 + (n % 4)}-${String(1 + (n % 9)).padStart(2, "0")}`;
    return {
      program: i % 17 === 0 ? "report" : (["perm", "pwd", "h2a", "cw1"] as const)[i % 4]!,
      case_number: `G-100-26${String(i % 90).padStart(3, "0")}-${String(900_000 - i * 37).padStart(6, "0")}`,
      status_group: group,
      filed_on: i % 23 === 0 ? null : day(i),
      decided_on: group === "waiting" ? null : day(i + 4),
      employer: i % 2 ? "Acme Corp" : "Beta LLC",
      employer_slug: i % 2 ? "acme-corp" : "beta-llc",
      firm: i % 3 ? "Fragrant LLP" : null,
      firm_slug: i % 3 ? "fragrant-llp" : null,
      job_title: i % 3 ? "Software Engineer" : "Farm Worker",
      state: i % 7 === 0 ? null : (["CA", "TX", "NOT IN USA"] as const)[i % 3]!,
      soc_group: i % 11 === 0 ? null : (["15-1252", "45-2092", "11-1021"] as const)[i % 3]!,
      visa_class: i % 13 === 0 ? null : (["PERM", "H-1B"] as const)[i % 2]!,
      country: i % 5 === 0 ? null : i % 97 === 1 ? "ESWATINI" : (["INDIA", "CHINA", "COTE D'IVOIRE"] as const)[i % 3]!,
      // One word spelled both ways DOL's files do.
      status: i % 19 === 0 ? null : i % 10 < 8 ? "CERTIFIED" : i % 10 === 8 ? "CERTIFIED - EXPIRED" : "CERTIFIED-EXPIRED",
      wage_yearly: i % 14 === 0 ? null : 40_000 + ((i * 7919) % 200_000) + 0.25,
      sources: "live",
    };
  });

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  makeIndex(db, [{ table: "case_search", rows: rowsOf() }]);
});
afterAll(() => db.close());

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, per: 25, ...over });
const read = (sql: string, args: readonly unknown[]) => db.prepare(sql).all(...(args as string[])) as Record<string, unknown>[];
const reader: Reader = async (sql, args) => read(sql, args);
const statements = async (ask: (r: Reader) => Promise<unknown>) => {
  const seen: { sql: string; args: readonly unknown[]; kept: boolean }[] = [];
  await ask(async (sql, args, _table, options) => (seen.push({ sql, args, kept: !!options?.kept }), read(sql, args)));
  return seen;
};

/** A search's answer without `_part`, the column one plan orders its rows by and no page reads. */
const answer = async (asked: SearchQuery, built?: typeof NOTHING_BUILT) => {
  const got = await searchCases(asked, reader, built);
  return { ...got, rows: got.rows.map((r) => ({ ...r, _part: undefined })) };
};

const WITHHELD = { employer: { slugs: ["beta-llc"], names: [] }, attorney: { slugs: [], names: [] } } as unknown as SearchQuery["withheld"];
/** Each search, and where its cases come from (slimLed): null when an index or a counts table holds all it tests. */
const SEARCHES: [Partial<SearchQuery>, SlimLead | null][] = [
  [{ text: "acme" }, "words"],
  [{ text: "nobody" }, "words"],
  [{ text: "engineer", programs: ["perm", "cw1"], groups: ["approved", "waiting"] }, "words"],
  [{ text: "beta worker", filedFrom: "2025-01-03", filedTo: "2026-02-05" }, "words"],
  [{ text: "engineer", states: ["CA", "NOT IN USA"], socs: ["15-1252"], withheld: WITHHELD }, "words"],
  [{ text: "engineer", employers: ["acme-corp"], visas: ["H-1B"] }, "words"],
  [{ employers: ["acme-corp"], programs: ["pwd"] }, "names"],
  [{ employers: ["acme-corp", "beta-llc"], socs: ["45-2092"], decidedFrom: "2025-02-01" }, "names"],
  [{ firms: ["fragrant-llp"], groups: ["denied", "approved"], states: ["TX"] }, "names"],
  [{ employers: ["acme-corp"], firms: ["fragrant-llp"], filedTo: "2025-03-01" }, "names"],
  [{ employers: ["acme-corp"], filedFrom: "2025-01-01" }, null],
  [{ firms: ["fragrant-llp"], decidedTo: "2026-01-01" }, "names"],
  [{ filedFrom: "2025-01-01", filedTo: "2025-12-31", decidedFrom: "2025-02-01", programs: ["perm"] }, "range"],
  [{ filedFrom: "2024-01-01", decidedFrom: "2024-02-01", decidedTo: "2025-01-31", groups: ["approved"], visas: ["PERM"] }, "range"],
  [{ filedFrom: "2024-01-01", decidedTo: "2026-03-01", programs: ["perm", "pwd"] }, "whole"],
  [{ visas: ["PERM", "H-1B"], socs: ["15-1252", "45-2092", "11-1021"] }, "whole"],
  [{ visas: ["PERM", "H-1B"], states: ["CA", "TX", "NOT IN USA"], filedFrom: "2024-01-02" }, "whole"],
  [{ filedFrom: "2024-01-01", filedTo: "2026-02-28", programs: ["perm"], groups: ["approved"] }, null],
  [{ filedTo: "2026-02-28", programs: ["pwd"], visas: ["PERM"] }, null],
  [{ decidedFrom: "2025-02-01", visas: ["H-1B"] }, null],
  [{ filedFrom: "2025-01-01", filedTo: "2025-02-28", socs: ["15-1252"] }, null],
  [{ states: ["CA"], socs: ["15-1252"] }, null],
  [{ statuses: ["CERTIFIED"] }, "whole"],
  [{ statuses: ["CERTIFIED"], wageMax: 200_000, programs: ["perm", "pwd"], groups: ["approved"] }, "whole"],
  [{ wageMin: 50_000.25, states: ["CA", "TX", "NOT IN USA"], filedFrom: "2024-02-01" }, "whole"],
  [{ statuses: ["CERTIFIED - EXPIRED"], programs: ["perm"] }, "whole"],
  [{ statuses: ["CERTIFIED"], wageMin: 230_000 }, "whole"],
  [{ statuses: ["CERTIFIED"], filedFrom: "2025-01-01", filedTo: "2025-12-31" }, "range"],
  [{ wageMax: 45_000, decidedFrom: "2025-01-01", decidedTo: "2025-12-31", filedFrom: "2024-02-01" }, "range"],
  [{ text: "engineer", statuses: ["CERTIFIED"], wageMin: 100_000 }, "words"],
  [{ employers: ["acme-corp"], wageMax: 150_000, withheld: WITHHELD }, "names"],
  [{ wageMin: 235_000, withheld: WITHHELD }, "whole"],
  [{ countries: ["INDIA"] }, "whole"],
  [{ countries: ["INDIA", "CHINA"], programs: ["perm"], groups: ["approved", "waiting"] }, "whole"],
  [{ countries: ["ESWATINI"], visas: ["H-1B"] }, "whole"],
  [{ countries: ["COTE D'IVOIRE"], states: ["CA", "TX"], socs: ["15-1252"], filedFrom: "2024-02-01" }, "whole"],
  [{ countries: ["INDIA"], decidedFrom: "2025-01-01", decidedTo: "2025-12-31", groups: ["denied"] }, "range"],
  [{ countries: ["CHINA"], filedFrom: "2025-01-01", decidedFrom: "2025-02-01", withheld: WITHHELD }, "whole"],
  [{ countries: ["CHINA"], statuses: ["CERTIFIED"], wageMin: 100_000 }, "whole"],
  [{ countries: ["INDIA"], text: "engineer" }, "words"],
  [{ countries: ["INDIA"], employers: ["acme-corp"], visas: ["PERM"] }, "names"],
  [{ countries: ["CHINA"], firms: ["fragrant-llp"], decidedTo: "2026-01-01" }, "names"],
];
const SORTS: Sort[] = ["filed-desc", "filed-asc", "decided-desc", "decided-asc", "employer-asc", "wage-desc", "country-asc"];
const CHIPS: FacetField[] = ["program", "status_group", "state", "soc_group", "visa_class", "country"];

describe("the slim table's numbers", () => {
  it("has one for every program DOL's cases have and every status group", () => {
    expect(Object.keys(codes.program).sort()).toEqual(PROGRAMS.filter((p) => p !== "uscis").sort());
    expect(Object.keys(codes.status_group).sort()).toEqual([...STATUS_GROUPS].sort());
  });
});

describe("a search read through the slim, counts and daily tables", () => {
  it.each(SEARCHES)("lists and counts the same cases, in the same order, as reading every case: %j", async (filters, lead) => {
    expect(slimLed(q(filters), "case_search")).toBe(lead);
    expect(slimLed(q(filters), "case_search", NOTHING_BUILT.case_search)).toBeNull();
    for (const sort of SORTS) {
      for (const page of [1, 2, 7, 90]) {
        const asked = q({ ...filters, sort, page });
        expect(await answer(asked), JSON.stringify({ sort, page })).toEqual(await answer(asked, NOTHING_BUILT));
      }
    }
  });

  it("draws every chart by period as reading every case does", async () => {
    for (const [filters, lead] of SEARCHES) {
      for (const lens of ["filed", "decided"] as const) {
        for (const grain of ["day", "week", "month", "quarter", "fy", "year"] as const) {
          const chart = (built?: typeof NOTHING_BUILT) => seriesOf(q(filters), grain, lens, reader, "2026-12-31", built);
          expect(await chart(), JSON.stringify({ lens, grain, filters })).toEqual(await chart(NOTHING_BUILT));
        }
        const read = await statements((r) => seriesOf(q(filters), "month", lens, r, "2026-12-31"));
        expect(read.some((x) => x.sql.includes("case_search_slim AS g")), JSON.stringify({ lens, filters })).toBe(lead !== null);
      }
    }
  });

  it("counts every chip as reading every case does", async () => {
    for (const [filters] of SEARCHES) {
      for (const field of CHIPS) {
        expect(await chipCountsOf(q(filters), field, reader), JSON.stringify({ field, filters })).toEqual(await chipCountsOf(q(filters), field, reader, NOTHING_BUILT));
      }
    }
  });

  it("opens no case but the page's own", async () => {
    // A read of the cases that neither cuts a page nor asks an index for row ids alone.
    const opens = ({ sql }: { sql: string }) => /FROM case_search (?:INDEXED BY \w+ )?WHERE/.test(sql) && !/SELECT rowid AS id FROM case_search/.test(sql) && !/LIMIT/.test(sql);
    for (const [filters] of SEARCHES.filter(([f, lead]) => lead !== null && !f.withheld)) {
      const seen = await statements((r) => searchCases(q(filters), r));
      expect(seen.filter(opens), JSON.stringify(filters)).toEqual([]);
    }
  });

  it("answers a search page's list, program chips and status chips from one count", async () => {
    const asked = q({ text: "engineer", programs: ["perm"], groups: ["approved"] });
    const seen = await statements(async (r) => {
      await searchCases(asked, r);
      await chipCountsOf(asked, "program", r);
      await chipCountsOf(asked, "status_group", r);
    });
    const counts = seen.filter((s) => s.sql.endsWith("GROUP BY 1, 2") && s.sql.includes("case_search_text"));
    expect(counts.length).toBe(3);
    expect(counts.every((s) => s.kept)).toBe(true);
    expect(new Set(counts.map((s) => JSON.stringify([s.sql, s.args]))).size).toBe(1);
  });

  it("leaves a search with a filter it doesn't hold, and a rare attribute, to the cases' own indexes", async () => {
    for (const other of [{ letters: ["A"] }, { sources: ["live"] }, { numbers: ["G-100-26001-000001"] }] as Partial<SearchQuery>[]) {
      expect(slimLed(q({ text: "engineer", ...other }), "case_search"), JSON.stringify(other)).toBeNull();
      expect(slimLed(q({ employers: ["acme-corp"], programs: ["perm"], ...other }), "case_search"), JSON.stringify(other)).toBeNull();
    }
    const held = read("SELECT COUNT(*) AS n FROM case_search WHERE soc_group = '11-1021'", []);
    expect(Number(held[0]!.n)).toBeLessThan(BROAD_ATTRS);
    for (const beside of [{ visas: ["PERM"] }, { statuses: ["CERTIFIED"], wageMin: 50_000 }] as Partial<SearchQuery>[]) {
      const seen = await statements((r) => searchCases(q({ socs: ["11-1021"], ...beside }), r));
      expect(seen.some((s) => s.sql.includes("case_search_slim")), JSON.stringify(beside)).toBe(false);
    }
  });
});

describe("a worker's country", () => {
  it("is walked down its own index newest first, counted from the counts table, and said to be on PERM cases only elsewhere", async () => {
    const seen = await statements((r) => searchCases(q({ countries: ["INDIA"], visas: ["H-1B"] }), r));
    expect(seen.some((s) => /INDEXED BY case_search_country_filed/.test(s.sql))).toBe(true);
    expect(seen.some((s) => /FROM case_search_counts/.test(s.sql))).toBe(true);
    // A build from before the country: neither its indexes nor its columns are named.
    const older = new Set(["case_search_slim", "case_search_slim.visa_class", "case_search_counts.visa_class"]);
    const before = await statements((r) => searchCases(q({ countries: ["INDIA"] }), r, { case_search: older }));
    expect(before.some((s) => /_country_|_counts|_slim/.test(s.sql))).toBe(false);
    expect(planList(q({ countries: ["INDIA"] }), "lca_search").refused.join()).toMatch(/PERM cases only/);
  });
});

describe("an exact status or a wage", () => {
  it("is read through its own index when few cases have it, and the rarer of the two leads", async () => {
    const idsFrom = async (filters: Partial<SearchQuery>) =>
      (await statements((r) => searchCases(q(filters), r))).map((s) => /SELECT rowid AS id FROM case_search WHERE (\w+)/.exec(s.sql)?.[1]).filter(Boolean);
    const common = { statuses: ["CERTIFIED"], wageMin: 50_000 };
    expect(await idsFrom(common)).toEqual([]);
    expect(new Set(await idsFrom({ ...common, wageMin: 235_000 }))).toEqual(new Set(["wage_yearly"]));
    expect(new Set(await idsFrom({ ...common, statuses: ["CERTIFIED - EXPIRED"] }))).toEqual(new Set(["status"]));
    expect(new Set(await idsFrom({ statuses: ["CERTIFIED - EXPIRED"], wageMin: 235_000, sort: "wage-desc" }))).toEqual(new Set(["wage_yearly"]));
  });
});

describe("a search a counts table holds", () => {
  it("counts a visa's cases, a range's and their chips from it", () => {
    const table = (filters: Partial<SearchQuery>) => (filters.filedFrom || filters.filedTo ? /FROM case_search_daily/ : /FROM case_search_counts/);
    for (const filters of [
      { visas: ["PERM"] },
      { visas: ["PERM", "H-1B"], programs: ["pwd"] },
      { filedFrom: "2024-02-01", programs: ["perm"] },
      { filedFrom: "2024-02-01", filedTo: "2026-01-31", programs: ["pwd"], visas: ["PERM"], groups: ["approved"] },
    ] as Partial<SearchQuery>[]) {
      expect(planList(q(filters), "case_search").countSql).toMatch(table(filters));
      if (filters.visas) expect(planList(q(filters), "case_search", false, false, false, false, NOTHING_BUILT.case_search).countSql).not.toMatch(/_daily|_counts/);
      for (const field of ["program", "status_group", "visa_class"] as FacetField[]) {
        expect(planFacets(q(filters), field, "case_search").sql).toMatch(table(filters));
      }
    }
  });
});
