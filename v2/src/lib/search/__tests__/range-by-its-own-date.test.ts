import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { listFor } from "../engine";
import { planFacets, planList, planOtherDate, RANGE_FETCH_MAX } from "../plan";
import { EMPTY_QUERY, type SearchQuery, type Sort } from "../query";
import { makeIndex, makeSortIndexes, type Row } from "./fixture";

/**
 * A range on one date with the list in another order (PERM filed on one day, newest decision first) reads the range
 * through that date's own index. Live, Dec 23 to 25 2026: the list walked every PERM decision to find one day's
 * filings and passed the 20 s deadline 47 times in 48 hours, its count 8 times.
 */

const GROUPS = ["waiting", "approved", "denied"] as const;
const DAY = { filedFrom: "2026-04-08", filedTo: "2026-04-08" };
const LISTS: Partial<SearchQuery>[] = [
  { programs: ["perm"], ...DAY },
  { programs: ["perm"], groups: ["approved"], ...DAY },
  { programs: ["perm", "pwd"], filedFrom: "2026-04-02", filedTo: "2026-04-20" },
  { programs: ["perm"], ...DAY, decidedFrom: "2026-06-03" },
  { programs: ["perm"], ...DAY, letters: ["B"] },
  { filedFrom: "2026-04-10" },
];

let db: DatabaseSync;
const asked: string[] = [];
const read = async (sql: string, args: readonly unknown[]) => {
  asked.push(sql);
  return db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
};
const pathOf = (sql: string, args: readonly unknown[]) =>
  (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(args as never[])) as { detail: string }[]).map((r) => r.detail).join(" | ");

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  const two = (n: number) => String(n).padStart(2, "0");
  const rows: Row[] = Array.from({ length: 1200 }, (_, i) => ({
    program: i % 3 === 0 ? "pwd" : "perm",
    case_number: `X-${String((i * 149) % 1200).padStart(4, "0")}`,
    status_group: GROUPS[(i * 7) % 3]!,
    employer: `${"ABC"[i % 3 === 0 ? 0 : (i >> 2) % 3]} Company ${i % 17}`,
    filed_on: i % 11 === 0 ? null : `2026-04-${two((i % 25) + 1)}`,
    decided_on: i % 4 === 0 ? null : `2026-06-${two(((i * 5) % 27) + 1)}`,
  }));
  makeIndex(db, [{ table: "case_search", rows }]);
  makeSortIndexes(db, "case_search");
});
afterAll(() => db.close());

const inList = (c: string, v: readonly string[] | undefined) => (v?.length ? `${c} IN (${v.map((x) => `'${x}'`).join(", ")})` : "1");
const whole = (q: Partial<SearchQuery>, order: string) =>
  db
    .prepare(
      `SELECT case_number FROM case_search WHERE ${inList("program", q.programs)} AND ${inList("status_group", q.groups)}` +
        `${q.filedFrom ? ` AND filed_on >= '${q.filedFrom}'` : ""}${q.filedTo ? ` AND filed_on <= '${q.filedTo}'` : ""}` +
        `${q.decidedFrom ? ` AND decided_on >= '${q.decidedFrom}'` : ""}${q.letters?.length ? ` AND ${inList("substr(employer, 1, 1)", q.letters)}` : ""}` +
        ` ORDER BY ${order}`,
    )
    .all()
    .map((r) => r.case_number);

const ORDERS: Partial<Record<Sort, string>> = {
  "decided-desc": "decided_on DESC, case_number DESC",
  "decided-asc": "decided_on IS NULL, decided_on ASC, case_number ASC",
};

describe("a filing range listed in the order of decisions", () => {
  for (const sort of Object.keys(ORDERS) as Sort[]) {
    it(`is every match sorted, page by page, with its exact count: ${sort}`, async () => {
      for (const list of LISTS) {
        const all = whole(list, ORDERS[sort]!);
        expect(all.length).toBeGreaterThan(5);
        for (let page = 1; page <= Math.ceil(all.length / 25) + 1; page++) {
          const q = { ...EMPTY_QUERY, ...list, sort, page, per: 25 };
          const { plan, total } = await listFor(q, "case_search", read);
          const got = (await read(plan.sql, plan.args)).map((r) => r.case_number);
          expect(got, JSON.stringify([list, page])).toEqual(all.slice((page - 1) * 25, page * 25));
          const n = total ?? Number((await read(plan.countSql, plan.countArgs))[0]!.n);
          expect(n, JSON.stringify(list)).toBe(all.length);
        }
      }
    });
  }

  it("reads the day's filings alone, and counts them without opening a case", async () => {
    asked.length = 0;
    const { plan, total } = await listFor({ ...EMPTY_QUERY, ...LISTS[0], sort: "decided-desc" }, "case_search", read);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain("case_search_daily");
    expect(total).not.toBeNull();
    expect(pathOf(plan.sql, plan.args)).toMatch(/SEARCH case_search USING INDEX case_search_walk_filed \(filed_on>\? AND filed_on<\?\)/);
  });

  it("counts a withheld employer's cases the same through the daily counts as through the walk", async () => {
    const held = { employer: { slugs: ["held-co"], names: ["B Company 1"], cases: [] } } as SearchQuery["withheld"];
    for (const list of [LISTS[0]!, LISTS[1]!, LISTS[4]!]) {
      const q = { ...EMPTY_QUERY, ...list, sort: "decided-desc" as const, withheld: held };
      const { plan, total } = await listFor(q, "case_search", read);
      const walked = planList(q, "case_search");
      const count = async (p: typeof plan) => Number((await read(p.countSql, p.countArgs))[0]!.n);
      const n = total ?? (await count(plan));
      expect(n, JSON.stringify(list)).toBe(await count(walked));
      // A first letter leaves the withheld name's rows out; without one they stay, masked, and are counted.
      if (list.letters) expect(n).toBeLessThan(whole(list, "1").length);
      else expect(n).toBe(whole(list, "1").length);
    }
  });

  it("answers the same without the date's index, naming none that isn't built", async () => {
    const bare = { case_search: new Set(["case_search_sort_employer"]) };
    for (const sort of ["decided-desc", "employer-asc"] as const) {
      const q = { ...EMPTY_QUERY, ...LISTS[0], sort, per: 100 };
      const kept = await listFor(q, "case_search", read);
      const soft = await listFor(q, "case_search", read, bare);
      expect(kept.plan.sql).toContain("INDEXED BY");
      expect(soft.plan.sql + soft.plan.countSql).not.toContain("INDEXED BY");
      expect(await read(soft.plan.sql, soft.plan.args)).toEqual(await read(kept.plan.sql, kept.plan.args));
      expect(Number((await read(soft.plan.countSql, soft.plan.countArgs))[0]!.n)).toBe(kept.total);
    }
  });

  it("keeps the walk along the list's own date when that range holds fewer cases, or the other holds too many", () => {
    const q = { ...EMPTY_QUERY, programs: ["perm" as const], ...DAY, sort: "decided-desc" as const };
    const other = planOtherDate(q, "case_search")!;
    expect(other.fits(500, null)).toBe(true);
    expect(other.fits(500, 200)).toBe(false);
    expect(other.fits(RANGE_FETCH_MAX + 1, null)).toBe(false);
    expect(planOtherDate({ ...q, sort: "filed-desc" }, "case_search")).toBeNull();
    expect(planOtherDate({ ...q, employers: ["acme"] }, "case_search")).toBeNull();
    expect(planOtherDate({ ...q, filedFrom: null, filedTo: null }, "case_search")).toBeNull();
  });
});

describe("a filing range in the order of names, and its chips", () => {
  const q = { ...EMPTY_QUERY, programs: ["perm" as const], ...DAY, sort: "employer-asc" as const, per: 25 };

  it("reads and counts the range through its date", async () => {
    asked.length = 0;
    const { plan, total } = await listFor(q, "case_search", read);
    const all = whole(q, "employer COLLATE NOCASE ASC, case_number ASC");
    expect(total).toBe(all.length);
    expect((await read(plan.sql, plan.args)).map((r) => r.case_number)).toEqual(all.slice(0, 25));
    expect(pathOf(plan.sql, plan.args)).toContain("case_search_walk_filed (filed_on>? AND filed_on<?)");
    expect(plan.countSql).toContain("FROM case_search_daily");
  });

  it("counts the status and program chips from the daily counts, and the others through its date", async () => {
    for (const field of ["status_group", "program"] as const) {
      const f = planFacets(q, field, "case_search");
      expect(f.sql, field).toContain("FROM case_search_daily");
      const byCase = `SELECT ${field} AS value, COUNT(*) AS n FROM case_search WHERE filed_on >= ? AND filed_on <= ?${field === "program" ? "" : " AND program = 'perm'"} GROUP BY ${field} ORDER BY n DESC, value`;
      expect(await read(f.sql, f.args), field).toEqual(await read(byCase, [q.filedFrom!, q.filedTo!]));
    }
    const f = planFacets(q, "state", "case_search");
    expect(pathOf(f.sql, f.args)).toContain("case_search_walk_filed (filed_on>? AND filed_on<?)");
  });
});
