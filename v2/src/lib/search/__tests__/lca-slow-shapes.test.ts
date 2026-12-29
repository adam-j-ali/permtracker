import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listFor, WORDS_COUNT_MS, type ReadOptions } from "../engine";
import { BROAD_ATTRS, BROAD_WORDS, countIn, planAttributeCount, planList, planOtherDate, RANGE_FETCH_MAX } from "../plan";
import { EMPTY_QUERY, type SearchQuery } from "../query";
import { makeIndex, makeSortIndexes, type Row } from "./fixture";

/**
 * The shapes of LCA search that passed the 20 s deadline between Dec 23 and 25 2026, each read through an index that
 * answers its tests, and each list the same as every match sorted.
 */

const GROUPS = ["approved", "withdrawn", "denied", "approved"] as const;
let db: DatabaseSync;
const asked: string[] = [];
const run = (sql: string, args: readonly unknown[]) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
const read = async (sql: string, args: readonly unknown[]) => {
  asked.push(sql);
  return run(sql, args);
};
const pathOf = (sql: string, args: readonly unknown[]) => run(`EXPLAIN QUERY PLAN ${sql}`, args).map((r) => r.detail).join(" | ");
const idsOf = (sql: string, args: readonly unknown[] = []) => run(sql, args).map((r) => r.case_number);
const n = (sql: string, args: readonly unknown[]) => Number(run(sql, args)[0]!.n);

const two = (x: number) => String(x).padStart(2, "0");
const rows: Row[] = Array.from({ length: 6000 }, (_, i) => ({
  program: "lca",
  case_number: `I-200-${String((i * 1009) % 6000).padStart(5, "0")}`,
  status_group: GROUPS[(i * 7) % 4]!,
  employer: i % 1999 === 0 ? null : `Company ${i % 53}`,
  job_title: i % 2 ? "Software Engineer" : "Analyst",
  soc_group: i % 3 ? "15-1252" : "13-2011",
  state: ["TX", "CA", "NY"][i % 5] ?? null,
  filed_on: i % 701 === 0 ? null : `20${two(20 + (i % 7))}-${two((i % 12) + 1)}-${two((i % 27) + 1)}`,
  decided_on: i % 11 === 0 ? null : i % 50 === 7 || i % 50 === 9 ? "2019-05-01" : `20${two(20 + (i % 7))}-${two(((i + 1) % 12) + 1)}-${two((i % 27) + 1)}`,
  wage_yearly: i % 37 === 0 ? null : 60_000 + ((i * 7919) % 90_000),
}));

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  makeIndex(db, [{ table: "lca_search", rows }]);
  makeSortIndexes(db, "lca_search");
});
afterAll(() => db.close());

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, per: 25, ...over });
const YEAR = { filedFrom: "2024-02-01", filedTo: "2024-12-24" };
const IN_YEAR = "filed_on >= '2024-02-01' AND filed_on <= '2024-12-24'";
/** Every page of the list as the plan reads it, against the same cases sorted whole. */
function samePages(over: Partial<SearchQuery>, where: string, order: string, walk: boolean, broad = false) {
  const all = idsOf(`SELECT case_number FROM lca_search WHERE ${where} ORDER BY ${order}`);
  expect(all.length).toBeGreaterThan(5);
  const pages = Math.ceil(all.length / 25);
  for (const page of new Set([1, 2, Math.max(1, pages - 1), pages, pages + 1])) {
    const plan = planList(q({ ...over, page }), "lca_search", broad, broad, broad, walk);
    expect(idsOf(plan.sql, plan.args), `page ${page}`).toEqual(all.slice((page - 1) * 25, page * 25));
    expect(n(plan.countSql, plan.countArgs)).toBe(all.length);
  }
}

describe("a short range in the order of another column", () => {
  const search = { ...YEAR, sort: "wage-desc" as const };

  it("is every match sorted, page by page, walked or fetched, with other filters or none", () => {
    for (const walk of [true, false]) {
      samePages(search, IN_YEAR, "wage_yearly IS NULL, wage_yearly DESC, case_number DESC", walk);
      samePages({ ...search, sort: "wage-asc" }, IN_YEAR, "wage_yearly IS NULL, wage_yearly ASC, case_number ASC", walk);
      const narrow = { ...search, groups: ["approved" as const], socs: ["15-1252"], states: ["TX"] };
      samePages(narrow, `${IN_YEAR} AND status_group = 'approved' AND soc_group = '15-1252' AND state = 'TX'`, "wage_yearly IS NULL, wage_yearly DESC, case_number DESC", walk);
    }
  });

  it("walks the wage index, the range's cases tested by row id from the date's own index", () => {
    const plan = planList(q(search), "lca_search", false, false, false, true);
    const path = pathOf(plan.sql, plan.args);
    expect(path).toContain("lca_search_sort_wage");
    expect(path).toContain("USING COVERING INDEX lca_search_walk_filed (filed_on>? AND filed_on<?)");
  });

  it("is fetched and sorted up to a hundred thousand cases, and walked past them", async () => {
    for (const [held, walked] of [[RANGE_FETCH_MAX, false], [RANGE_FETCH_MAX + 1, true]] as const) {
      const { plan } = await listFor(q(search), "lca_search", async () => [{ n: held }]);
      expect(plan.sql.includes("first_part"), String(held)).toBe(walked);
    }
  });

  it("names no date index that isn't built", () => {
    const plan = planList(q(search), "lca_search", false, false, false, true, new Set(["lca_search_sort_wage"]));
    expect(plan.sql).not.toContain("INDEXED BY");
    expect(idsOf(plan.sql, plan.args)).toHaveLength(25);
  });

  it("leaves a withheld employer's cases out of a list sorted by name, and out of its count", () => {
    const withheld = { employer: { slugs: [], names: ["Company 7"], cases: [] } } as SearchQuery["withheld"];
    samePages({ ...YEAR, sort: "employer-asc", withheld }, `${IN_YEAR} AND employer IS NOT 'Company 7'`, "employer IS NULL, employer COLLATE NOCASE ASC, case_number ASC", true);
  });
});

describe("the cases lacking a column", () => {
  it("are read only once the ones that have it run out, and still come last", () => {
    samePages({ groups: ["approved"], sort: "employer-asc" }, "status_group = 'approved'", "employer IS NULL, employer COLLATE NOCASE ASC, case_number ASC", true);
    const plan = planList(q({ groups: ["approved"], sort: "employer-asc" }), "lca_search", false, false, false, true);
    expect(plan.sql).toContain("CASE WHEN (SELECT COUNT(*) FROM first_part) < ? THEN ? ELSE 0 END");
    expect(plan.args.filter((a) => a === 25)).toHaveLength(4);
  });
});

describe("an occupation or a worksite within a short range of the list's own date", () => {
  it("walks the date, the attribute and the status tested on each entry", () => {
    for (const [over, where, order, index] of [
      [{ ...YEAR, socs: ["15-1252"], groups: ["approved"], sort: "filed-desc" }, `${IN_YEAR} AND soc_group = '15-1252' AND status_group = 'approved'`, "filed_on DESC, case_number DESC", "walk_filed (filed_on"],
      [{ decidedFrom: "2024-02-01", decidedTo: "2024-12-24", states: ["TX"], sort: "decided-asc" }, "decided_on >= '2024-02-01' AND decided_on <= '2024-12-24' AND state = 'TX'", "decided_on ASC, case_number ASC", "walk_decided (decided_on"],
    ] as const) {
      samePages(over as unknown as Partial<SearchQuery>, where, order, false);
      const plan = planList(q(over as unknown as Partial<SearchQuery>), "lca_search");
      expect(pathOf(plan.sql, plan.args)).toContain(`INDEX lca_search_${index}`);
      expect(pathOf(plan.sql, plan.args)).not.toContain("TEMP B-TREE");
      expect(pathOf(plan.countSql, plan.countArgs)).toContain(`COVERING INDEX lca_search_${index}`);
    }
  });

  it("counts the attribute without the range when the range is long, to pick the walk", async () => {
    const long = q({ filedFrom: "2020-01-01", filedTo: "2026-12-24", socs: ["15-1252"], sort: "filed-desc" });
    const count = planAttributeCount(long, "lca_search")!;
    expect(count.sql).not.toContain("filed_on");
    expect(n(count.sql, count.args)).toBe(BROAD_ATTRS + 1);
    const { plan } = await listFor(long, "lca_search", read);
    expect(pathOf(plan.sql, plan.args)).toContain("INDEX lca_search_walk_filed (filed_on");
    // A range on the other date is no part of the walk, so it isn't counted this way.
    expect(planAttributeCount({ ...long, decidedFrom: "2024-01-01" }, "lca_search")).toBeNull();
  });

  it("reads a range on the other date through that date, its count never taken from the days alone", async () => {
    const over = { ...YEAR, states: ["TX"], sort: "decided-desc" as const };
    const { plan, total } = await listFor(q(over), "lca_search", read);
    expect(total).toBeNull();
    expect(planOtherDate(q(over), "lca_search")!.exact).toBe(false);
    const all = idsOf(`SELECT case_number FROM lca_search WHERE ${IN_YEAR} AND state = 'TX' ORDER BY decided_on DESC, case_number DESC`);
    expect(idsOf(plan.sql, plan.args)).toEqual(all.slice(0, 25));
    expect(countIn(plan, q(over), await read(plan.countSql, plan.countArgs))).toBe(all.length);
  });
});

describe("a common word, oldest filing first", () => {
  it("walks the dates and lists the cases with no filing day last", () => {
    const over = { text: "software", sort: "filed-asc" as const };
    samePages(over, "job_title = 'Software Engineer'", "filed_on IS NULL, filed_on ASC, case_number ASC", false, true);
    const plan = planList(q(over), "lca_search", true, false, true);
    expect(pathOf(plan.sql, plan.args)).toContain("lca_search_walk_filed (filed_on>?)");
  });
});

describe("one occupation's cases with one decision, newest filing first", () => {
  const search = { socs: ["15-1252"], groups: ["approved" as const], sort: "filed-desc" as const };
  const where = "soc_group = '15-1252' AND status_group = 'approved'";

  it("is every match sorted, with the cases filed after their decision and those with no decision day in place", () => {
    const odd = "filed_on > decided_on";
    expect(idsOf(`SELECT case_number FROM lca_search WHERE ${where} AND ${odd}`).length).toBeGreaterThan(25);
    expect(idsOf(`SELECT case_number FROM lca_search WHERE ${where} AND decided_on IS NULL`).length).toBeGreaterThan(25);
    samePages(search, where, "filed_on DESC, case_number DESC", false, true);
  });

  it("reads the newest decisions of that occupation, never every filing", () => {
    const plan = planList(q(search), "lca_search", false, true);
    const path = pathOf(plan.sql, plan.args);
    expect(path).toContain("lca_search_soc_grp_decided (soc_group=? AND status_group=? AND decided_on>?)");
    expect(path).toContain("lca_search_sort_days (<expr><?)");
    expect(path).not.toContain("SCAN lca_search");
    expect(path).not.toContain("walk_filed");
    // Before its indexes are all built, the list is read the old way.
    expect(planList(q(search), "lca_search", false, true, false, false, new Set(["lca_search_soc_grp_decided"])).sql).not.toContain("since");
    expect(planList(q({ ...search, groups: ["waiting"] }), "lca_search", false, true).sql).not.toContain("since");
    expect(planList(q({ ...search, states: ["TX"] }), "lca_search", false, true).sql).not.toContain("since");
  });
});

describe("the check for a common word", () => {
  const search = q({ text: "software", sort: "filed-desc" });
  const failing = (message: string) => async (sql: string, args: readonly unknown[], _table: string, { withinMs }: ReadOptions = {}) => {
    if (withinMs) {
      expect(withinMs).toBe(WORDS_COUNT_MS);
      throw new Error(message);
    }
    return read(sql, args);
  };
  const walksDates = (sql: string) => sql.includes("+rowid IN");
  // A search file from before its side table held the filing days: common words walk the dates.
  const WALKS = { lca_search: new Set<string>() };

  it("takes one still counting at its limit as common, and asks again when it never got to run", async () => {
    const slow = await listFor({ ...search, text: "nobody" }, "lca_search", failing("database query deadline (3000ms, local read ran 3.0 s after waiting 0.0 s): x"), WALKS);
    expect(walksDates(slow.plan.sql)).toBe(true);
    const waited = await listFor({ ...search, text: "nobody" }, "lca_search", failing("database query deadline (3000ms, local read never started, waited 3.0 s, 9 more waiting): x"));
    expect(walksDates(waited.plan.sql)).toBe(false);
    await expect(listFor(search, "lca_search", failing("disk I/O error"))).rejects.toThrow("disk I/O error");
    expect(n("SELECT COUNT(*) AS n FROM lca_search WHERE job_title = 'Software Engineer'", [])).toBeGreaterThan(BROAD_WORDS);
  });
});
