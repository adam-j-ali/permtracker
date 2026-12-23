import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LETTER_INDEX, letterLed, letterWindow, planFacets, planList, planSeries } from "../plan";
import { EMPTY_QUERY, type SearchQuery, type Sort } from "../query";
import { makeIndex, makeSortIndexes, ROWS, type Row } from "./fixture";

/**
 * A first letter alone (the employer directory's letters, `?letter=J&programs=perm`). Dec 14 2026, live: its list and
 * its count each read all 1.94 million PERM cases through the program-wage index and passed the 20 s deadline on every
 * release. Planned here against the live file's own indexes and planner statistics (read from search.db that day), so
 * EXPLAIN chooses as the live file does: a fixture that builds an index the live file lacks passed a change the live
 * file couldn't serve once (Dec 14 2026, the withheld-name fix).
 */

/** The live case index's indexes on case_search, Dec 14 2026 (PRAGMA index_list): the contract's sort indexes aren't built. */
const LIVE_INDEXES: [string, string, string][] = [
  ["prog_grp_filed", "program, status_group, filed_on", ""],
  ["prog_grp_decided", "program, status_group, decided_on", ""],
  ["grp_filed", "status_group, filed_on", ""],
  ["grp_decided", "status_group, decided_on", ""],
  ["walk_filed", "filed_on, case_number, program, status_group, state, soc_group, visa_class", ""],
  ["walk_decided", "decided_on, case_number, program, status_group, state, soc_group, visa_class", ""],
  ["emp_filed", "employer_slug, filed_on", "employer_slug IS NOT NULL"],
  ["firm_decided", "firm_slug, decided_on", "firm_slug IS NOT NULL"],
  ["state_grp_decided", "state, status_group, decided_on", "state IS NOT NULL"],
  ["soc_grp_decided", "soc_group, status_group, decided_on", "soc_group IS NOT NULL"],
  ["prog_wage", "program, wage_yearly", ""],
  ["state_prog_grp", "state, program, status_group", "state IS NOT NULL"],
  ["soc_state_prog_grp", "soc_group, state, program, status_group", "soc_group IS NOT NULL"],
  ["visa_state_prog_grp", "visa_class, state, program, status_group", "visa_class IS NOT NULL"],
  ["prog_state_grp", "program, state, status_group", "state IS NOT NULL"],
  ["prog_soc_grp", "program, soc_group, status_group", "soc_group IS NOT NULL"],
  ["prog_visa_grp", "program, visa_class, status_group", "visa_class IS NOT NULL"],
];

/** The live file's sqlite_stat1 for case_search, Dec 14 2026; the employer index's row as ANALYZE would write it. */
const LIVE_STATS: [string, string][] = [
  ["case_search_emp_filed", "3321839 5 2"],
  ["case_search_firm_decided", "2083189 17 2"],
  ["case_search_grp_decided", "3482781 2001 2001"],
  ["case_search_grp_filed", "3482781 2001 14"],
  ["case_search_prog_grp_decided", "3482781 2001 2001 2001"],
  ["case_search_prog_grp_filed", "3482781 2001 2001 8"],
  ["case_search_prog_soc_grp", "2879069 2001 25 14"],
  ["case_search_prog_state_grp", "2936121 2001 1001 286"],
  ["case_search_prog_visa_grp", "2883003 2001 2001 2001"],
  ["case_search_prog_wage", "3482781 2001 2001"],
  ["case_search_soc_grp_decided", "2879069 2001 2001 2"],
  ["case_search_soc_state_prog_grp", "2879069 2001 167 81 50"],
  ["case_search_state_grp_decided", "2936121 2001 2001 3"],
  ["case_search_state_prog_grp", "2936121 2001 801 223"],
  ["case_search_visa_state_prog_grp", "2883003 401 38 38 20"],
  ["case_search_walk_decided", "3482781 445 1 1 1 1 1 1"],
  ["case_search_walk_filed", "3482781 6 1 1 1 1 1 1"],
  ["sqlite_autoindex_case_search_1", "3482781 2001 1"],
];

let n = 0;
const perm = (employer: string, filed: string, over: Partial<Row> = {}): Row => ({
  program: "perm",
  case_number: `G-100-26999-${String(++n).padStart(6, "0")}`,
  status_group: "approved",
  filed_on: filed,
  decided_on: filed.replace(/^2025/, "2026"),
  employer,
  ...over,
});

/**
 * Names at every edge of the rule (upper(substr(trim(employer), 1, 1)): trim takes spaces only, upper ASCII only): a
 * space before the name, small letters, the last letter, digits, a mark before "a" and after "z", a letter past ASCII,
 * a tab, a withheld employer, one outside the year and one in another program.
 */
const EXTRA: Row[] = [
  perm("  Jupiter Labs", "2026-06-01"),
  perm("jade systems", "2026-05-01"),
  perm("Juno Foods", "2025-01-10"),
  perm("Jane Q Example", "2026-07-01", { employer_slug: "jane-q-example" }),
  perm("Zeta Corp", "2026-03-01"),
  perm("zz top llc", "2026-03-02"),
  perm("3M Company", "2026-04-01"),
  perm("Équipe Inc", "2026-04-02"),
  perm("[Bracket] Co", "2026-04-03"),
  perm("{Brace} Co", "2026-04-04"),
  perm("\tTab Corp", "2026-04-05"),
  perm("", "2026-04-06"),
  { ...perm("Jasper Farms", "2026-04-07"), program: "pwd" },
];
const WITHHELD = { employer: { slugs: ["jane-q-example"], names: [], cases: [] } };
const TODAY = "2026-12-14";

/** The month pages' rule, in JavaScript: the letter a name is listed under, "#" for anything but A to Z. */
function initial(name: string | null | undefined): string | null {
  if (name === null || name === undefined) return null;
  const first = name.replace(/^ +/, "").slice(0, 1).replace(/[a-z]/, (c) => c.toUpperCase());
  return /^[A-Z]$/.test(first) ? first : "#";
}

function makeLive(withEmployerIndex: boolean): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  makeIndex(db, [{ table: "case_search", rows: [...ROWS, ...EXTRA] }]);
  for (const [name, cols, where] of LIVE_INDEXES) {
    db.exec(`CREATE INDEX IF NOT EXISTS case_search_${name} ON case_search (${cols})${where ? ` WHERE ${where}` : ""}`);
  }
  if (withEmployerIndex) makeSortIndexes(db, "case_search");
  db.exec("ANALYZE sqlite_schema");
  const stat = db.prepare("INSERT INTO sqlite_stat1 (tbl, idx, stat) VALUES ('case_search', ?, ?)");
  for (const [idx, s] of LIVE_STATS) stat.run(idx, s);
  if (withEmployerIndex) stat.run(`case_search_${LETTER_INDEX}`, "3400000 12 1 1 1");
  db.exec("ANALYZE sqlite_schema");
  return db;
}

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, programs: ["perm"], withheld: WITHHELD, ...over });
const explain = (db: DatabaseSync, sql: string, args: (string | number)[]) =>
  db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String((r as { detail: string }).detail)).join(" | ");

/** Every perm case the rule lists under `letters` (and in the range, when there is one), the withheld one left out. */
function expected(db: DatabaseSync, letters: string[], from?: string, to?: string, col = "filed_on"): string[] {
  const all = db.prepare(`SELECT case_number, employer, employer_slug, ${col} AS day FROM case_search WHERE program = 'perm'`).all() as {
    case_number: string;
    employer: string | null;
    employer_slug: string | null;
    day: string | null;
  }[];
  return all
    .filter((r) => letters.includes(initial(r.employer) ?? "") && r.employer_slug !== "jane-q-example")
    .filter((r) => !from || (r.day !== null && r.day >= from && r.day <= to!))
    .map((r) => r.case_number)
    .sort();
}

function read(db: DatabaseSync, query: SearchQuery) {
  const plan = planList({ ...query, per: 100 }, "case_search");
  const rows = (db.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
  const total = Number((db.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n);
  return { plan, rows, total };
}

describe("a first letter alone, on the live file's indexes", () => {
  let db: DatabaseSync;
  beforeAll(() => {
    db = makeLive(false);
  });
  afterAll(() => db.close());

  it("is a first letter with nothing else but programs and status groups", () => {
    expect(letterLed(q({ letters: ["J"] }))).toBe(true);
    expect(letterLed(q({ letters: ["J"], groups: ["approved"] }))).toBe(true);
    expect(letterLed(q({ letters: ["J"], filedFrom: "2026-01-01" }))).toBe(false);
    expect(letterLed(q({ letters: ["J"], states: ["CA"] }))).toBe(false);
    expect(letterLed(q({}))).toBe(false);
  });

  it("reads the last 12 months of the list's own date, and says so", () => {
    const filed = letterWindow(q({ letters: ["J"] }), false, TODAY);
    expect(filed.query).toMatchObject({ filedFrom: "2025-12-15", filedTo: TODAY, decidedFrom: null });
    expect(filed.note).toMatch(/last 12 months of filings/);
    const decided = letterWindow(q({ letters: ["J"], sort: "decided-desc" }), false, TODAY);
    expect(decided.query).toMatchObject({ decidedFrom: "2025-12-15", decidedTo: TODAY, filedFrom: null });
    expect(decided.note).toMatch(/last 12 months of decisions/);
    // Anything else is left as it was.
    for (const other of [q({ letters: ["J"], filedFrom: "2024-01-01" }), q({ text: "acme" }), q({ letters: ["J"], sort: "employer-asc" })]) {
      expect(letterWindow(other, false, TODAY)).toEqual({ query: other, note: null });
    }
  });

  for (const sort of ["filed-desc", "filed-asc", "decided-desc", "decided-asc"] as Sort[]) {
    it(`walks the date index for its list and its count, with no sort of the whole program (${sort})`, () => {
      const { query } = letterWindow(q({ letters: ["J"], sort }), false, TODAY);
      const { plan, rows, total } = read(db, query);
      const walk = sort.startsWith("filed") ? "case_search_walk_filed" : "case_search_walk_decided";
      const rowsPlan = explain(db, plan.sql, plan.args);
      expect(rowsPlan).toContain(walk);
      expect(rowsPlan).not.toMatch(/TEMP B-TREE|prog_wage|SCAN case_search\b/);
      expect(explain(db, plan.countSql, plan.countArgs)).toContain(walk);
      // The same cases the rule names, in that year.
      const want = expected(db, ["J"], "2025-12-15", TODAY, sort.startsWith("filed") ? "filed_on" : "decided_on");
      expect([...rows].sort()).toEqual(want);
      expect(total).toBe(want.length);
    });
  }

  for (const sort of ["filed-desc", "decided-desc"] as Sort[]) {
    it(`counts its chips and bars along the same dates, never through the program or a status index (${sort})`, () => {
      const { query } = letterWindow(q({ letters: ["J"], sort }), false, TODAY);
      const walk = sort.startsWith("filed") ? "case_search_walk_filed" : "case_search_walk_decided";
      for (const asked of [query, { ...query, groups: ["approved" as const] }]) {
        const chips = planFacets(asked, "status_group", "case_search");
        expect(explain(db, chips.sql, chips.args)).toContain(walk);
        expect(explain(db, chips.sql, chips.args)).not.toMatch(/prog_|grp_filed|grp_decided|SCAN case_search\b/);
        const total = (db.prepare(chips.sql).all(...chips.args) as { n: number }[]).reduce((s, r) => s + Number(r.n), 0);
        expect(total).toBe(read(db, { ...asked, groups: [] }).total);
      }
      const bars = planSeries(query, "month", "filed", "case_search");
      expect(explain(db, bars.sql, bars.args)).toContain(walk);
      expect(explain(db, bars.sql, bars.args)).not.toMatch(/prog_|SCAN case_search\b/);
    });
  }
});

describe("a first letter alone, once the employer's sort index is built", () => {
  let db: DatabaseSync;
  beforeAll(() => {
    db = makeLive(true);
  });
  afterAll(() => db.close());

  it("reads every year newest first, and only an oldest-first list keeps the window", () => {
    const newest = q({ letters: ["J"] });
    expect(letterWindow(newest, true, TODAY)).toEqual({ query: newest, note: null });
    expect(letterWindow(q({ letters: ["J"], sort: "decided-desc" }), true, TODAY).note).toBeNull();
    expect(letterWindow(q({ letters: ["J"], sort: "filed-asc" }), true, TODAY).note).toMatch(/last 12 months of filings/);
  });

  for (const sort of ["filed-desc", "decided-desc"] as Sort[]) {
    it(`walks the date index for its list and counts through the employer index alone (${sort})`, () => {
      const { plan } = read(db, q({ letters: ["J"], sort }));
      const rowsPlan = explain(db, plan.sql, plan.args);
      expect(rowsPlan).toContain(sort === "filed-desc" ? "case_search_walk_filed" : "case_search_walk_decided");
      expect(rowsPlan).not.toMatch(/TEMP B-TREE/);
      const countPlan = explain(db, plan.countSql, plan.countArgs);
      expect(countPlan).toContain("COVERING INDEX case_search_sort_employer");
      expect(countPlan).not.toMatch(/SCAN case_search\b|prog_wage/);
    });
  }

  it("counts exactly the cases the month pages' rule lists, every letter and #, a withheld name left out", () => {
    for (const letter of [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"]) {
      const { rows, total } = read(db, q({ letters: [letter] }));
      const want = expected(db, [letter]);
      expect([...rows].sort(), letter).toEqual(want);
      expect(total, letter).toBe(want.length);
    }
    // Several at once, "#" among them, and with a status group.
    const several = read(db, q({ letters: ["J", "Z", "#"] }));
    expect(several.total).toBe(expected(db, ["J", "Z", "#"]).length);
    expect(read(db, q({ letters: ["J"], groups: ["withdrawn"] })).total).toBe(0);
    // The edges are really there: a space before the name, small letters, the last letter, marks and a letter past ASCII.
    expect(expected(db, ["J"]).length).toBe(3);
    expect(expected(db, ["Z"]).length).toBe(2);
    expect(expected(db, ["#"]).length).toBe(6);
  });
});
