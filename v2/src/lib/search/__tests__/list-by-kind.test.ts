import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { planFacets, planList } from "../plan";
import { EMPTY_QUERY, type SearchQuery, type Sort } from "../query";
import { makeIndex, type Row } from "./fixture";

/**
 * A list of programs and statuses read a program and status at a time (planByKind): the same cases in the same order as
 * sorting every match, on every page, with days that repeat and cases that have none. Live, Dec 23 2026: approved PERM
 * cases, newest filing first, walked past 0.7 s; read this way, 17 ms.
 */

const PROGRAMS = ["perm", "pwd", "h2a", "report"] as const;
const GROUPS = ["waiting", "approved", "closed"] as const;
const LISTS: Partial<SearchQuery>[] = [
  { programs: ["perm"], groups: ["approved"] },
  { programs: ["perm"], groups: ["waiting"] },
  { programs: ["perm", "pwd"], groups: ["approved", "waiting"] },
  { programs: ["h2a"], groups: ["closed"] },
  { programs: ["pwd"] },
  { groups: ["waiting"] },
  { programs: ["cw1"], groups: ["approved"] },
  {},
];

let db: DatabaseSync;
beforeAll(() => {
  db = new DatabaseSync(":memory:");
  const day = (i: number, year: number) => `${year}-${String((i % 11) + 1).padStart(2, "0")}-${String((i % 3) + 1).padStart(2, "0")}`;
  const rows: Row[] = Array.from({ length: 360 }, (_, i) => ({
    program: PROGRAMS[i % 4]!,
    case_number: `X-${String((i * 149) % 360).padStart(4, "0")}`,
    status_group: GROUPS[(i * 7) % 3]!,
    // One case in five has no filing day, and one in seven no decision.
    filed_on: i % 5 === 0 ? null : day(i, 2025),
    decided_on: i % 7 === 0 ? null : day(i * 5, 2026),
  }));
  makeIndex(db, [{ table: "case_search", rows }]);
});
afterAll(() => db.close());

const WHOLE: Partial<Record<Sort, string>> = {
  "filed-desc": "filed_on DESC, case_number DESC",
  "filed-asc": "filed_on IS NULL, filed_on ASC, case_number ASC",
  "decided-desc": "decided_on DESC, case_number DESC",
};
const inList = (column: string, values: readonly string[] | undefined) => (values?.length ? `${column} IN (${values.map((v) => `'${v}'`).join(", ")})` : "1");

describe("a list of programs and statuses in date order", () => {
  for (const sort of Object.keys(WHOLE) as Sort[]) {
    it(`is every match sorted, page by page: ${sort}`, () => {
      for (const list of LISTS) {
        // Cases still waiting have no decision to sort by, so that order becomes their filing order (listedSort).
        if (sort === "decided-desc" && list.groups?.length === 1 && list.groups[0] === "waiting") continue;
        const all = db
          .prepare(`SELECT case_number FROM case_search WHERE ${inList("program", list.programs)} AND ${inList("status_group", list.groups)} ORDER BY ${WHOLE[sort]}`)
          .all()
          .map((r) => r.case_number);
        for (let page = 1; page <= Math.ceil(all.length / 25) + 1; page++) {
          const plan = planList({ ...EMPTY_QUERY, ...list, sort, page, per: 25 }, "case_search");
          const got = db.prepare(plan.sql).all(...plan.args).map((r) => r.case_number);
          expect(got, `${JSON.stringify(list)} page ${page}`).toEqual(all.slice((page - 1) * 25, page * 25));
        }
      }
    });
  }

  it("reads each pair on its own index, and leaves the walk where every day has a match", () => {
    const sql = (over: Partial<SearchQuery>) => planList({ ...EMPTY_QUERY, ...over }, "case_search").sql;
    expect(sql({ programs: ["perm"], groups: ["approved"] })).toContain("INDEXED BY case_search_prog_grp_filed");
    expect(sql({ programs: ["h2a"], groups: ["closed"], sort: "decided-desc" })).toContain("INDEXED BY case_search_prog_grp_decided");
    for (const walked of [{}, { programs: ["perm"] }, { programs: ["perm"], groups: ["approved"], sort: "decided-desc" }, { programs: ["perm"], groups: ["approved"], page: 200 }] as Partial<SearchQuery>[]) {
      expect(sql(walked), JSON.stringify(walked)).not.toContain("INDEXED BY");
    }
    const plan = planList({ ...EMPTY_QUERY, programs: ["perm"], groups: ["approved"] }, "case_search");
    const steps = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String(r.detail));
    expect(steps.join(" | ")).toMatch(/SEARCH case_search USING INDEX case_search_prog_grp_filed \(program=\? AND status_group=\?\)/);
    expect(steps.join(" | ")).toMatch(/LAST TERM OF ORDER BY/);
  });

  it("never says an LCA's program, which every one of them is: their indexes start at the status", () => {
    const lcas = (over: Partial<SearchQuery>) => planList({ ...EMPTY_QUERY, programs: ["lca"], ...over }, "lca_search");
    const { sql } = lcas({ groups: ["approved"] });
    expect(sql).toContain("INDEXED BY lca_search_grp_filed");
    expect(sql).not.toMatch(/\bprogram IN/);
    for (const over of [{ states: ["TX"] }, { wageMin: 100_000 }, { sort: "wage-desc" }, { filedFrom: "2026-01-01" }] as Partial<SearchQuery>[]) {
      expect(lcas(over).sql, JSON.stringify(over)).not.toMatch(/\bprogram IN/);
    }
    // Counted by state beside a status, the state's own index is the way in; a program that narrows the count keeps its own.
    const byState = (over: Partial<SearchQuery>, table: "case_search" | "lca_search") => planFacets({ ...EMPTY_QUERY, groups: ["approved"], ...over }, "state", table).sql;
    expect(byState({ programs: ["lca"] }, "lca_search")).toMatch(/\+status_group IN/);
    expect(byState({}, "case_search")).toMatch(/\+status_group IN/);
    expect(byState({ programs: ["perm"] }, "case_search")).toMatch(/WHERE program IN \(\?\) AND status_group IN/);
    // Asked for another program alone, the LCAs' table holds none.
    expect(planList({ ...EMPTY_QUERY, programs: ["perm"] }, "lca_search").sql).toMatch(/WHERE 0\b/);
  });
});
