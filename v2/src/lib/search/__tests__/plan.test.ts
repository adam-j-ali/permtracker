import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BROAD_ATTRS, planAttributeCount, planFacets, planList, planListed, planSeries, planWordCount, tablesFor } from "../plan";
import { EMPTY_QUERY, type SearchQuery } from "../query";
import { makeIndex, RECEIPT_ROWS, ROWS } from "./fixture";

/**
 * The planner against a real SQLite table built to the index contract (SEARCH-DESIGN-2026-12-01.md, "The index
 * contract"), with its words table linked by rowid. Nine cases cover the overlaps: a case in DOL's file and live, one
 * only live, an older three-part number from the history, a seasonal case with its job posting, and a people's report
 * with no DOL number. The USCIS sample's receipts are in their own table (Dec 9 2026).
 */

let db: DatabaseSync;

beforeAll(() => {
  db = new DatabaseSync(":memory:");
  makeIndex(db, [
    { table: "case_search", rows: ROWS },
    { table: "uscis_search", rows: RECEIPT_ROWS },
  ]);
});

afterAll(() => db.close());

const q = (over: Partial<SearchQuery>): SearchQuery => ({ ...EMPTY_QUERY, ...over });
const short = (n: string) => (n.startsWith("report:") ? n : n.slice(-2));

function run(query: SearchQuery): { numbers: string[]; total: number; refused: string[] } {
  const plan = planList(query, "case_search");
  const rows = db.prepare(plan.sql).all(...plan.args) as { case_number: string }[];
  const total = (db.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n;
  return { numbers: rows.map((r) => short(r.case_number)), total, refused: plan.refused };
}

describe("planList", () => {
  it("employers starting with a letter, by the month pages' rule, alone or with a month (Dec 2 2026)", () => {
    expect(run(q({ letters: ["G"] })).numbers.sort()).toEqual(["05", "10"]);
    expect(run(q({ letters: ["G"], filedFrom: "2026-04-01", filedTo: "2026-04-30" })).numbers).toEqual(["10"]);
    // "#" is a number or symbol; a case with no employer is in no letter.
    expect(run(q({ letters: ["#"] })).total).toBe(0);
    // Several letters, "#" among them: any of them.
    expect(run(q({ letters: ["B", "O", "#"] })).numbers.sort()).toEqual(["03", "41"]);
  });

  it("several values on one filter find cases holding any of them, and one value is plain equality (Dec 2 2026)", () => {
    expect(run(q({ programs: ["perm", "pwd"], states: ["CA", "TX"] })).numbers.sort()).toEqual(["01", "02", "03", "04", "10"]);
    expect(run(q({ employers: ["beta-llc", "gamma-inc"] })).numbers.sort()).toEqual(["03", "10"]);
    expect(run(q({ statuses: ["ANALYST REVIEW", "DENIED"] })).numbers.sort()).toEqual(["02", "03"]);
    // Two filters with several values each: any value of each, both filters at once.
    expect(run(q({ states: ["CA", "TX"], employers: ["beta-llc", "gamma-inc"] })).numbers.sort()).toEqual(["03", "10"]);
    expect(planList(q({ states: ["CA"] }), "case_search").sql).toMatch(/state = \?/);
    expect(planList(q({ states: ["CA", "TX"] }), "case_search").sql).toMatch(/state IN \(\?, \?\)/);
  });

  it("with nothing asked, lists every case newest filing first", () => {
    const { numbers, total } = run(q({}));
    expect(total).toBe(9);
    expect(numbers).toEqual(["09", "10", "03", "02", "05", "04", "01", "report:42", "41"]);
  });

  it("certified cases filed from April 2026 on, with no employer needed (the owner's own example)", () => {
    const { numbers } = run(q({ programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01" }));
    expect(numbers).toEqual(["10"]);
  });

  it("any filter alone and together: programs and a state", () => {
    expect(run(q({ programs: ["perm", "pwd"], states: ["CA"] })).numbers.sort()).toEqual(["01", "02", "04", "10"]);
  });

  it("a range takes its first and last day whole, and nothing after", () => {
    expect(run(q({ filedFrom: "2026-04-10", filedTo: "2026-04-10" })).numbers).toEqual(["02"]);
    // Through a whole month: March's last day counts, April's first doesn't.
    expect(run(q({ filedFrom: "2026-03-01", filedTo: "2026-03-31", programs: ["h2a", "pwd"] })).numbers).toEqual(["05"]);
  });

  it("decided in a month", () => {
    expect(run(q({ decidedFrom: "2026-11-01", decidedTo: "2026-11-30" })).numbers.sort()).toEqual(["03", "10"]);
  });

  it("one status in the agency's words, alone or with its program", () => {
    expect(run(q({ statuses: ["ANALYST REVIEW"] })).numbers).toEqual(["02"]);
    expect(run(q({ programs: ["perm"], statuses: ["DENIED"] })).numbers).toEqual(["03"]);
    expect(run(q({ programs: ["pwd"], statuses: ["DENIED"] })).total).toBe(0);
  });

  it("a wage floor", () => {
    expect(run(q({ wageMin: 100000 })).numbers.sort()).toEqual(["01", "04", "10", "41"]);
  });

  it("an employer and a law firm by their pages", () => {
    expect(run(q({ employers: ["acme-corp"] })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
    expect(run(q({ firms: ["fragomen"] })).numbers).toEqual(["01"]);
  });

  it("by source: cases one source holds, or any of several", () => {
    expect(run(q({ sources: ["history"] })).numbers).toEqual(["41"]);
    expect(run(q({ sources: ["posting", "report"] })).numbers.sort()).toEqual(["05", "report:42"]);
  });

  it("words find employers, job titles and firms, every word required", () => {
    expect(run(q({ text: "acme" })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
    expect(run(q({ text: "acme software" })).numbers.sort()).toEqual(["01", "04"]);
    expect(run(q({ text: "Softw" })).numbers.sort()).toEqual(["01", "04"]);
  });

  it("a case number or a receipt goes straight to that case", () => {
    const plan = planList(q({ text: "g-100-26045-000001" }), "case_search");
    expect(plan.direct).toEqual({ caseNumber: "G-100-26045-000001", kind: "dol" });
    expect(run(q({ text: "G-100-26045-000001" })).numbers).toEqual(["01"]);
    expect(planList(q({ text: " ioe0000000001 " }), "case_search").direct).toEqual({ caseNumber: "IOE0000000001", kind: "receipt" });
    // The receipt is in the receipts' table (Dec 9 2026); DOL's has no such case.
    const receipt = planList(q({ text: "ioe0000000001" }), "uscis_search");
    expect((db.prepare(receipt.sql).all(...receipt.args) as { case_number: string }[]).map((r) => r.case_number)).toEqual(["IOE0000000001"]);
    expect(run(q({ text: "ioe0000000001" })).numbers).toEqual([]);
  });

  it("quotes and operators in the words never reach SQL or the word search as syntax", () => {
    expect(() => run(q({ text: `acme" OR 1=1 --` }))).not.toThrow();
    expect(() => run(q({ text: "NEAR(acme beta) AND *" }))).not.toThrow();
    expect(run(q({ text: `acme"` })).numbers.sort()).toEqual(["01", "02", "04", "09"]);
  });

  it("words with nothing searchable in them are set aside in words, and the rest still searches", () => {
    const { total, refused } = run(q({ text: "!!! ---" }));
    expect(total).toBe(9);
    expect(refused.join(" ")).toMatch(/words/);
  });

  it("sorts by wage with the unknown wages last", () => {
    expect(run(q({ sort: "wage-desc" })).numbers.slice(0, 6)).toEqual(["10", "01", "04", "41", "03", "05"]);
  });

  it("sorts by decision with the undecided last, either way", () => {
    // Undecided: PERM 02. Ties on a day go by case number.
    expect(run(q({ sort: "decided-asc" })).numbers).toEqual(["41", "05", "report:42", "09", "04", "01", "03", "10", "02"]);
    expect(run(q({ sort: "decided-desc" })).numbers).toEqual(["10", "03", "01", "04", "09", "report:42", "05", "41", "02"]);
  });

  it("sorts by days to a decision, quickest first, the undecided last", () => {
    // 09: 13 days, 05: 21, 04: 163, the report: 182, 01: 208, 10: 214, 03: 223, 41: 231.
    expect(run(q({ sort: "days-asc" })).numbers.slice(0, 8)).toEqual(["09", "05", "04", "report:42", "01", "10", "03", "41"]);
  });

  it("pages through the same order, and counts every match whatever the page", () => {
    const page2 = run(q({ per: 2, page: 2 }));
    expect(page2.numbers).toEqual(["03", "02"]);
    expect(page2.total).toBe(9);
    expect(run(q({ per: 2, page: 50 })).numbers).toEqual([]);
  });

  it("says in words when a filter can't match a case still waiting, and still runs", () => {
    const { numbers, refused } = run(q({ groups: ["waiting"], wageMin: 50000 }));
    expect(numbers).toEqual([]);
    expect(refused.join(" ")).toMatch(/wage/);
    const sorted = run(q({ groups: ["waiting"], sort: "decided-desc" }));
    expect(sorted.refused.join(" ")).toMatch(/decided/);
    expect(sorted.numbers).toEqual(["02"]);
  });
});

describe("a state, occupation or visa search reads the way its size calls for (Dec 2 2026)", () => {
  // Live, PERM in California or Texas took over 20 s: the planner read every PERM case through the program index,
  // then filtered and sorted them. The indexes the contract makes (scripts/build_case_index.py), for EXPLAIN.
  const plan = (sql: string, args: (string | number)[]) =>
    db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String((r as { detail: string }).detail)).join(" ");
  beforeAll(() => {
    db.exec("CREATE INDEX IF NOT EXISTS case_search_walk_filed ON case_search (filed_on, case_number, program, status_group, state, soc_group, visa_class)");
    db.exec("CREATE INDEX IF NOT EXISTS case_search_state_grp_decided ON case_search (state, status_group, decided_on) WHERE state IS NOT NULL");
    db.exec("CREATE INDEX IF NOT EXISTS case_search_prog_wage ON case_search (program, wage_yearly)");
  });

  it("asks a capped count first, only for a search on those alone and in date order", () => {
    const count = planAttributeCount(q({ programs: ["perm"], states: ["CA", "TX"] }), "case_search")!;
    expect(count.sql).toMatch(new RegExp(`LIMIT ${BROAD_ATTRS + 1}\\)$`));
    expect((db.prepare(count.sql).get(...count.args) as { n: number }).n).toBe(4);
    expect(planAttributeCount(q({ programs: ["perm"] }), "case_search")).toBeNull();
    expect(planAttributeCount(q({ states: ["CA"], employers: ["acme-corp"] }), "case_search")).toBeNull();
    expect(planAttributeCount(q({ states: ["CA"], sort: "wage-desc" }), "case_search")).toBeNull();
  });

  it("a broad one walks the date index; a narrow one reads its own index; the count always reads its own", () => {
    const asked = q({ programs: ["perm"], states: ["CA", "TX"] });
    const broad = planList(asked, "case_search", false, true);
    expect(plan(broad.sql, broad.args)).toMatch(/case_search_walk_filed/);
    const narrow = planList(asked, "case_search", false, false);
    expect(plan(narrow.sql, narrow.args)).toMatch(/case_search_state_grp_decided/);
    for (const p of [broad, narrow]) expect(plan(p.countSql, p.countArgs)).toMatch(/case_search_state_grp_decided/);
    // Either way, the same cases.
    const ids = (p: ReturnType<typeof planList>) => (db.prepare(p.sql).all(...p.args) as { case_number: string }[]).map((r) => r.case_number);
    expect(ids(broad)).toEqual(ids(narrow));
    expect(run(asked).numbers.sort()).toEqual(["01", "02", "03", "10"]);
  });

  it("the status counts read through the state's index, and the state's own counts never lose the program's", () => {
    const status = planFacets(q({ programs: ["perm"], states: ["CA", "TX"] }), "status_group", "case_search");
    expect(status.sql).toMatch(/\+program IN/);
    expect(plan(status.sql, status.args)).toMatch(/case_search_state_grp_decided/);
    const own = planFacets(q({ programs: ["perm"], states: ["CA"] }), "state", "case_search");
    expect(own.sql).not.toMatch(/\+program/);
  });
});

describe("changed from and changed to (Dec 2 2026)", () => {
  const moved = (query: SearchQuery) => {
    const plan = planList(query, "case_search");
    return Object.fromEntries(
      (db.prepare(plan.sql).all(...plan.args) as { case_number: string; moved: string | null }[]).map((r) => [short(r.case_number), r.moved]),
    );
  };

  it("finds cases by where they went, where they came from, or both, any of several on each side", () => {
    expect(run(q({ changedTo: ["CERTIFIED"] })).numbers).toEqual(["10"]);
    expect(run(q({ changedFrom: ["ANALYST REVIEW"] })).numbers.sort()).toEqual(["02", "03", "10"]);
    expect(run(q({ changedFrom: ["ANALYST REVIEW"], changedTo: ["DENIED", "CERTIFIED"] })).numbers.sort()).toEqual(["03", "10"]);
    expect(run(q({ changedFrom: ["IN PROCESS"] })).numbers).toEqual(["04"]);
  });

  it("the change's days alone find any move in them, a case once however often it moved", () => {
    expect(run(q({ changedStart: "2026-11-28", changedEnd: "2026-11-30" })).numbers.sort()).toEqual(["02", "03", "10"]);
    expect(run(q({ changedStart: "2026-11-21" })).total).toBe(3);
    expect(run(q({ changedTo: ["ANALYST REVIEW"], changedStart: "2026-11-25" })).numbers).toEqual(["02"]);
    expect(run(q({ changedTo: ["RFI ISSUED"], changedStart: "2026-11-25" })).total).toBe(0);
  });

  it("with any other filter, both at once", () => {
    expect(run(q({ changedFrom: ["ANALYST REVIEW"], employers: ["beta-llc"] })).numbers).toEqual(["03"]);
    expect(run(q({ changedFrom: ["ANALYST REVIEW"], groups: ["waiting"] })).numbers).toEqual(["02"]);
    expect(run(q({ changedTo: ["CERTIFIED"], programs: ["pwd"] })).total).toBe(0);
  });

  it("each row says the newest move that matched it", () => {
    expect(moved(q({ changedFrom: ["ANALYST REVIEW"] }))).toMatchObject({ "02": "ANALYST REVIEW|RFI ISSUED|2026-11-20", "10": "ANALYST REVIEW|CERTIFIED|2026-11-30" });
    expect(moved(q({ changedStart: "2026-11-21" }))["02"]).toBe("RFI ISSUED|ANALYST REVIEW|2026-11-28");
    // A search that isn't about moves reads no move.
    expect(planList(q({ programs: ["perm"] }), "case_search").sql).not.toMatch(/_moves/);
  });

  it("counts the statuses cases moved from and to, within the other side's pick and every filter", () => {
    const facet = (query: SearchQuery, field: "changed_from" | "changed_to") => {
      const plan = planFacets(query, field, "case_search");
      return Object.fromEntries((db.prepare(plan.sql).all(...plan.args) as { value: string; n: number }[]).map((r) => [r.value, Number(r.n)]));
    };
    expect(facet(q({}), "changed_from")).toEqual({ "ANALYST REVIEW": 3, "RFI ISSUED": 1, "IN PROCESS": 1 });
    expect(facet(q({ changedFrom: ["ANALYST REVIEW"] }), "changed_to")).toEqual({ "RFI ISSUED": 1, DENIED: 1, CERTIFIED: 1 });
    // Its own side's pick is left out, so the other values still show what picking them would add.
    expect(facet(q({ changedFrom: ["ANALYST REVIEW"] }), "changed_from")).toEqual({ "ANALYST REVIEW": 3, "RFI ISSUED": 1, "IN PROCESS": 1 });
    expect(facet(q({ programs: ["perm"] }), "changed_from")).toEqual({ "ANALYST REVIEW": 3, "RFI ISSUED": 1 });
    expect(facet(q({ states: ["TX"] }), "changed_to")).toEqual({ DENIED: 1 });
    expect(facet(q({ changedStart: "2026-11-25" }), "changed_to")).toEqual({ "ANALYST REVIEW": 1, DENIED: 1, CERTIFIED: 1 });
  });
});

describe("how a list reads in date order (Dec 2 2026)", () => {
  it("walks the date's own index for a program list: the terms can't take an index of their own", () => {
    const plan = planList(q({ programs: ["perm", "pwd"] }), "case_search");
    expect(plan.sql).toMatch(/\+program IN \(\?, \?\)/);
    const shown = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" ");
    expect(shown).toMatch(/case_search_filed|SCAN case_search/);
    // The same answers either way.
    const plain = planList(q({ programs: ["perm", "pwd"], groups: ["approved"], sort: "wage-desc" }), "case_search");
    expect(plain.sql).not.toMatch(/\+program/);
  });

  it("leaves a dated search to its own index: program, status and a date range read the program-status-date index", () => {
    // Dec 2 2026, live: walking the date index for PERM certified cases filed since April took 13 s on the server.
    // The index contract's own index (scripts/build_case_index.py), which the fixture doesn't otherwise make.
    db.exec("CREATE INDEX IF NOT EXISTS case_search_prog_grp_filed ON case_search (program, status_group, filed_on)");
    const plan = planList(q({ programs: ["perm"], groups: ["approved"], filedFrom: "2026-04-01" }), "case_search");
    expect(plan.sql).not.toMatch(/\+program|\+status_group/);
    const shown = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" ");
    expect(shown).toMatch(/case_search_prog_grp_filed/);
  });

  it("counts words alone from the words table, and the same as counting the rows", () => {
    const plan = planList(q({ text: "acme" }), "case_search");
    expect(plan.countSql).toMatch(/^SELECT COUNT\(\*\) AS n FROM case_search_text WHERE case_search_text MATCH \?$/);
    const fast = (db.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n;
    const slow = (db.prepare("SELECT COUNT(*) AS n FROM case_search WHERE rowid IN (SELECT rowid FROM case_search_text WHERE case_search_text MATCH ?)").get(plan.countArgs[0]) as { n: number }).n;
    expect(fast).toBe(slow);
    // Words with a filter other than programs and statuses count the rows themselves.
    expect(planList(q({ text: "acme", programs: ["perm"], states: ["CA"] }), "case_search").countSql).toMatch(/^SELECT COUNT\(\*\) AS n FROM case_search WHERE/);
  });

  it("counts words within programs and statuses without opening a case, the same as counting the rows", () => {
    // Dec 22 2026, live: "software engineer" in PERM took 2.7 s through the cases, and past the 20 s limit beside a build.
    const rows = (sql: string, args: unknown[]) => db.prepare(sql).all(...(args as string[])) as { value: string; n: number }[];
    const held = { employer: { slugs: ["acme-corp"], names: [] }, attorney: { slugs: [], names: [] } };
    for (const asked of [
      q({ text: "acme", programs: ["perm"] }),
      q({ text: "acme", groups: ["waiting", "approved"] }),
      q({ text: "engineer", programs: ["perm", "pwd"], groups: ["approved"] }),
      q({ text: "engineer", programs: ["perm"], withheld: held as never }),
    ]) {
      const list = planList({ ...asked, per: 100 }, "case_search");
      expect(list.countSql).toMatch(/case_search_groups/);
      const listed = rows(list.sql, list.args) as unknown as { program: string; status_group: string }[];
      expect(rows(list.countSql, list.countArgs)[0]!.n).toBe(listed.length);
      for (const field of ["program", "status_group"] as const) {
        const own = field === "program" ? { ...asked, programs: [] } : { ...asked, groups: [] };
        const wide = planList({ ...own, per: 100 }, "case_search");
        const truth: Record<string, number> = {};
        for (const c of rows(wide.sql, wide.args) as unknown as Record<string, string>[]) truth[c[field]!] = (truth[c[field]!] ?? 0) + 1;
        const chips = planFacets(asked, field, "case_search");
        expect(chips.sql).toMatch(/case_search_groups/);
        expect(Object.fromEntries(rows(chips.sql, chips.args).map((r) => [r.value, r.n]))).toEqual(truth);
      }
    }
  });

  it("walks the date index for broad words only, and answers the same cases", () => {
    const query = q({ text: "acme" });
    const narrow = planList(query, "case_search");
    const broad = planList(query, "case_search", true);
    expect(narrow.sql).toMatch(/ rowid IN \(SELECT rowid FROM case_search_text/);
    expect(broad.sql).toMatch(/\+rowid IN \(SELECT rowid FROM case_search_text/);
    expect(db.prepare(broad.sql).all(...broad.args)).toEqual(db.prepare(narrow.sql).all(...narrow.args));
  });

  it("reads words in a short date window through the date index, and answers the same counts", () => {
    // Dec 2 2026: "amazon" over two weeks took 19.9 s fetching its 67,297 matches to test each one's date, and 0.05 s
    // walking the two weeks and testing each case against the words' list.
    const short = q({ text: "acme", programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-02-15" });
    const long = q({ text: "acme", programs: ["perm"], filedFrom: "2025-01-01", filedTo: "2026-02-15" });
    const walked = planSeries(short, "day", "filed", "case_search");
    expect(walked.sql).toMatch(/\+rowid IN \(SELECT rowid FROM case_search_text/);
    expect(walked.sql).toMatch(/\+program IN/);
    expect(planSeries(long, "day", "filed", "case_search").sql).toMatch(/ rowid IN \(SELECT rowid FROM case_search_text/);
    expect(planSeries(q({ text: "acme", filedFrom: "2026-01-01" }), "day", "filed", "case_search").sql).not.toMatch(/\+rowid/);
    const plain = planSeries(long, "day", "filed", "case_search");
    const shortAll = db.prepare(walked.sql).all(...walked.args) as { start: string }[];
    const longAll = (db.prepare(plain.sql).all(...plain.args) as { start: string }[]).filter((r) => r.start >= "2026-01-01");
    expect(shortAll).toEqual(longAll);
  });

  it("counts a search's words so the list knows which way to read, and none for a case number", () => {
    const count = planWordCount(q({ text: "acme corp" }), "case_search");
    expect(count?.sql).toMatch(/FROM case_search_text WHERE case_search_text MATCH \?/);
    expect((db.prepare(count!.sql).get(...count!.args) as { n: number }).n).toBeGreaterThan(0);
    expect(planWordCount(q({ text: "G-100-26045-000001" }), "case_search")).toBeNull();
    expect(planWordCount(q({}), "case_search")).toBeNull();
  });
});

describe("a list of case numbers (Dec 2 2026)", () => {
  const plan = (sql: string, args: (string | number)[]) =>
    db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((r) => String((r as { detail: string }).detail)).join(" ");
  // Every index the contract makes that a listed search's other filters could take (scripts/build_case_index.py).
  beforeAll(() => {
    for (const ddl of [
      "case_search_walk_filed ON case_search (filed_on, case_number, program, status_group, state, soc_group, visa_class)",
      "case_search_prog_grp_filed ON case_search (program, status_group, filed_on)",
      "case_search_grp_filed ON case_search (status_group, filed_on)",
      "case_search_state_grp_decided ON case_search (state, status_group, decided_on) WHERE state IS NOT NULL",
      "case_search_emp_filed ON case_search (employer_slug, filed_on) WHERE employer_slug IS NOT NULL",
      "case_search_prog_wage ON case_search (program, wage_yearly)",
    ]) {
      db.exec(`CREATE INDEX IF NOT EXISTS ${ddl}`);
    }
  });

  it("finds exactly the cases listed, in the search's own order, and counts them", () => {
    // Act
    const got = run(q({ numbers: ["G-100-26101-000003", "A-23043-00641", "G-100-26045-000001"] }));

    // Assert: newest filing first, as any search.
    expect(got.numbers).toEqual(["03", "01", "41"]);
    expect(got.total).toBe(3);
    expect(got.refused).toEqual([]);
  });

  it("takes every sort, as any search does", () => {
    const listed = ["G-100-26101-000003", "A-23043-00641", "G-100-26045-000001", "G-100-26120-000010"];
    expect(run(q({ numbers: listed, sort: "wage-desc" })).numbers).toEqual(["10", "01", "41", "03"]);
    // Acme Corp, Beta LLC, Gamma Inc, Old Co.
    expect(run(q({ numbers: listed, sort: "employer-asc" })).numbers).toEqual(["01", "03", "10", "41"]);
  });

  it("narrows by every other filter: a status keeps the listed cases that hold it", () => {
    const listed = ["G-100-26045-000001", "G-100-26100-000002", "G-100-26101-000003"];
    expect(run(q({ numbers: listed, groups: ["approved"] })).numbers).toEqual(["01"]);
    expect(run(q({ numbers: listed, states: ["CA"], text: "acme" })).numbers).toEqual(["02", "01"]);
    expect(run(q({ numbers: listed, programs: ["pwd"] })).total).toBe(0);
    // A move: of the three, only 03 was denied on Nov 30.
    expect(run(q({ numbers: listed, changedTo: ["DENIED"] })).numbers).toEqual(["03"]);
  });

  it("a list of one is a list, never the shortcut to one case", () => {
    const one = planList(q({ numbers: ["G-100-26045-000001"] }), "case_search");
    expect(one.direct).toBeUndefined();
    expect(run(q({ numbers: ["G-100-26045-000001"] })).numbers).toEqual(["01"]);
  });

  it("an empty list matches no case, never every case, in its counts as in its list", () => {
    const empty = run(q({ numbers: [] }));
    expect(empty.total).toBe(0);
    expect(empty.numbers).toEqual([]);
    for (const field of ["status_group", "program", "changed_from"] as const) {
      const facet = planFacets(q({ numbers: [] }), field, "case_search");
      expect(db.prepare(facet.sql).all(...facet.args), field).toEqual([]);
    }
  });

  it("a list this table holds none of matches nothing here, and says so", () => {
    const lcaOnly = run(q({ numbers: ["I-200-26100-000011"], programs: ["perm"] }));
    expect(lcaOnly.total).toBe(0);
    expect(lcaOnly.refused.join(" ")).toMatch(/None of the case numbers is in the programs picked/);
  });

  it("reads each case by its key, whatever else is asked: no other filter takes an index of its own", () => {
    const listed = ["G-100-26045-000001", "G-100-26100-000002"];
    for (const over of [
      {},
      { programs: ["perm" as const], groups: ["approved" as const] },
      { states: ["CA"], filedFrom: "2026-04-01", filedTo: "2026-04-30", text: "acme" },
      { employers: ["acme-corp"], wageMin: 1000 },
    ]) {
      const p = planList(q({ numbers: listed, ...over }), "case_search");
      expect(plan(p.sql, p.args), JSON.stringify(over)).toMatch(/sqlite_autoindex_case_search_1 \(program=\? AND case_number=\?\)/);
      expect(plan(p.countSql, p.countArgs), JSON.stringify(over)).toMatch(/sqlite_autoindex_case_search_1 \(program=\? AND case_number=\?\)/);
    }
  });

  it("never walks the dates or counts its words for a list", () => {
    const listed = q({ numbers: ["G-100-26045-000001"], text: "acme", filedFrom: "2026-02-01", filedTo: "2026-02-28" });
    expect(planWordCount(listed, "case_search")).toBeNull();
    expect(planAttributeCount(q({ numbers: ["G-100-26045-000001"], states: ["CA"] }), "case_search")).toBeNull();
    expect(run(listed).numbers).toEqual(["01"]);
  });

  it("counts by status, period and move within the list", () => {
    const listed = q({ numbers: ["G-100-26045-000001", "G-100-26100-000002", "G-100-26101-000003"] });
    const facet = planFacets(listed, "status_group", "case_search");
    expect(Object.fromEntries((db.prepare(facet.sql).all(...facet.args) as { value: string; n: number }[]).map((r) => [r.value, r.n]))).toEqual({
      approved: 1,
      waiting: 1,
      denied: 1,
    });
    const series = planSeries(listed, "month", "filed", "case_search");
    expect((db.prepare(series.sql).all(...series.args) as { start: string; n: number }[]).map((r) => `${r.start} ${r.n}`)).toEqual([
      "2026-02-01 1",
      "2026-04-01 1",
      "2026-04-01 1",
    ]);
    const moves = planFacets(listed, "changed_from", "case_search");
    expect(moves.sql).toMatch(/m\.case_number IN/);
    expect(Object.fromEntries((db.prepare(moves.sql).all(...moves.args) as { value: string; n: number }[]).map((r) => [r.value, r.n]))).toEqual({
      "ANALYST REVIEW": 2,
      "RFI ISSUED": 1,
    });
  });

  it("asks each table for the listed numbers it holds, and none when it holds none", () => {
    const listed = q({ numbers: ["G-100-26045-000001", "I-200-26100-000011", "G-100-99999-999999"] });
    const here = planListed(listed, "case_search")!;
    expect((db.prepare(here.sql).all(...here.args) as { case_number: string }[]).map((r) => r.case_number)).toEqual(["G-100-26045-000001"]);
    expect(planListed(q({ numbers: ["G-100-26045-000001"] }), "lca_search")).toBeNull();
    expect(planListed(q({}), "case_search")).toBeNull();
  });
});

describe("tablesFor", () => {
  it("reads LCAs from their own database and everything else from the main one", () => {
    expect(tablesFor(q({}))).toEqual(["case_search", "lca_search"]);
    expect(tablesFor(q({ programs: ["perm"] }))).toEqual(["case_search"]);
    expect(tablesFor(q({ programs: ["lca"] }))).toEqual(["lca_search"]);
    expect(tablesFor(q({ programs: ["lca", "pwd"] }))).toEqual(["case_search", "lca_search"]);
  });

  it("reads a list of case numbers from the tables holding them: an LCA's from the LCA database (Dec 2 2026)", () => {
    expect(tablesFor(q({ numbers: ["G-100-26045-000001", "P-100-26050-000004"] }))).toEqual(["case_search"]);
    expect(tablesFor(q({ numbers: ["I-200-26100-000011", "I-07135-3458699"] }))).toEqual(["lca_search"]);
    expect(tablesFor(q({ numbers: ["I-200-26100-000011", "G-100-26045-000001"] }))).toEqual(["case_search", "lca_search"]);
    // Within the programs picked; a list none of them holds still reads one table, which answers nothing.
    expect(tablesFor(q({ numbers: ["I-200-26100-000011", "G-100-26045-000001"], programs: ["perm"] }))).toEqual(["case_search"]);
    expect(tablesFor(q({ numbers: ["I-200-26100-000011"], programs: ["perm"] }))).toEqual(["case_search"]);
    expect(tablesFor(q({ numbers: [] }))).toEqual(["case_search"]);
  });

  it("reads the same plan from either table", () => {
    const plan = planList(q({ programs: ["lca"], states: ["CA"], text: "acme" }), "lca_search");
    expect(plan.sql).toMatch(/FROM lca_search/);
    expect(plan.sql).toMatch(/lca_search_text/);
    expect(() => db.prepare(plan.sql)).not.toThrow();
  });
});

describe("planSeries", () => {
  it("counts each period's cases by status group, by the filing date or the decision date", () => {
    const filed = planSeries(q({ programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-12-31" }), "month", "filed", "case_search");
    const rows = db.prepare(filed.sql).all(...filed.args) as { start: string; status_group: string; n: number }[];
    expect(rows).toEqual([
      { start: "2026-02-01", status_group: "approved", n: 1 },
      { start: "2026-04-01", status_group: "approved", n: 1 },
      { start: "2026-04-01", status_group: "denied", n: 1 },
      { start: "2026-04-01", status_group: "waiting", n: 1 },
      { start: "2026-07-01", status_group: "withdrawn", n: 1 },
    ]);
    const decided = planSeries(q({ programs: ["perm"] }), "fy", "decided", "case_search");
    const byFy = db.prepare(decided.sql).all(...decided.args) as { start: string; status_group: string; n: number }[];
    // FY2024 holds the old case; FY2026 one approval and one withdrawal; FY2027 the two November decisions.
    expect(byFy.map((r) => `${r.start} ${r.status_group} ${r.n}`)).toEqual([
      "2023-10-01 approved 1",
      "2025-10-01 approved 1",
      "2025-10-01 withdrawn 1",
      "2026-10-01 approved 1",
      "2026-10-01 denied 1",
    ]);
  });
});

describe("planSeries reads the daily counts when it can (Dec 2 2026)", () => {
  const series = (p: { sql: string; args: (string | number)[] }) =>
    (db.prepare(p.sql).all(...p.args) as { start: string; status_group: string; n: number }[]).map((r) => `${r.start} ${r.status_group} ${Number(r.n)}`);

  it("a chart of programs, statuses and its own dates reads the daily table, and counts what the cases count", () => {
    for (const [query, lens] of [
      [q({ programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-12-31" }), "filed"],
      [q({ programs: ["perm", "pwd"], groups: ["approved"] }), "decided"],
      [q({}), "filed"],
    ] as const) {
      for (const grain of ["day", "week", "month", "quarter", "fy", "year"] as const) {
        const fast = planSeries(query, grain, lens, "case_search");
        expect(fast.sql).toMatch(/FROM case_search_daily/);
        // The same chart counted from the cases themselves.
        const slow = planSeries({ ...query, sources: ["file", "history", "live", "posting", "sample", "report", "app"] }, grain, lens, "case_search");
        expect(slow.sql).not.toMatch(/_daily/);
        expect(series(fast)).toEqual(series(slow));
      }
    }
  });

  it("any other filter, or the other date's range, counts the cases", () => {
    expect(planSeries(q({ states: ["CA"] }), "month", "filed", "case_search").sql).not.toMatch(/_daily/);
    expect(planSeries(q({ decidedFrom: "2026-01-01" }), "month", "filed", "case_search").sql).not.toMatch(/_daily/);
    expect(planSeries(q({ text: "acme" }), "month", "filed", "case_search").sql).not.toMatch(/_daily/);
  });
});

describe("planFacets", () => {
  it("with only programs and statuses asked, counts from the counts table, with the same answers (Dec 2 2026)", () => {
    for (const query of [q({}), q({ programs: ["perm"] }), q({ groups: ["approved", "waiting"] }), q({ programs: ["perm", "pwd"], groups: ["approved"] })]) {
      const plan = planList(query, "case_search");
      expect(plan.countSql).toMatch(/FROM case_search_counts/);
      const fast = (db.prepare(plan.countSql).get(...plan.countArgs) as { n: number }).n;
      const asked = [["program", query.programs], ["status_group", query.groups]] as const;
      const where = asked.flatMap(([c, v]) => (v.length ? [`${c} IN (${v.map((x) => `'${x}'`).join(", ")})`] : [])).join(" AND ") || "1";
      const slow = (db.prepare(`SELECT COUNT(*) AS n FROM case_search WHERE ${where}`).get() as { n: number }).n;
      expect(fast).toBe(slow);
      for (const field of ["program", "status_group"] as const) {
        const facet = planFacets(query, field, "case_search");
        expect(facet.sql).toMatch(/FROM case_search_counts/);
        const scanned = planFacets({ ...query, letters: ["A"] }, field, "case_search");
        expect(scanned.sql).not.toMatch(/_counts/);
      }
    }
    // Any other filter counts the rows themselves.
    expect(planList(q({ programs: ["perm"], filedFrom: "2026-04-01" }), "case_search").countSql).toMatch(/COUNT\(\*\) AS n FROM case_search WHERE/);
    expect(planFacets(q({}), "state", "case_search").sql).not.toMatch(/_counts/);
  });

  it("counts each program and status from the counts table exactly as counting the rows does", () => {
    for (const field of ["program", "status_group"] as const) {
      const fast = planFacets(q({ programs: ["perm", "pwd", "h2a"] }), field, "case_search");
      const slowSql = `SELECT ${field} AS value, COUNT(*) AS n FROM case_search WHERE ${field === "program" ? "1" : "program IN ('perm','pwd','h2a')"} GROUP BY ${field} ORDER BY n DESC, value`;
      expect(db.prepare(fast.sql).all(...fast.args)).toEqual(db.prepare(slowSql).all());
    }
  });

  it("counts each value of a filter within every other filter, leaving out the filter's own choice", () => {
    const plan = planFacets(q({ states: ["CA"], groups: ["approved"] }), "status_group", "case_search");
    const rows = db.prepare(plan.sql).all(...plan.args) as { value: string; n: number }[];
    expect(Object.fromEntries(rows.map((r) => [r.value, r.n]))).toEqual({ approved: 3, waiting: 1 });
  });

  it("only counts a known field", () => {
    expect(() => planFacets(q({}), "case_number; DROP" as never, "case_search")).toThrow();
  });
});

describe("programs and a date range with no status (Dec 8 2026)", () => {
  // Live, Dec 8 2026: PERM filed in November 2025, newest first, took 23.4 s through the program-wage index (the
  // program-status-date index can't use the date without a status) and 0.01 s walking the date index.
  beforeAll(() => {
    db.exec("CREATE INDEX IF NOT EXISTS case_search_prog_wage ON case_search (program, wage_yearly)");
    db.exec("CREATE INDEX IF NOT EXISTS case_search_walk_filed ON case_search (filed_on, case_number, program, status_group, state, soc_group, visa_class)");
  });
  const ranged = q({ programs: ["perm"], filedFrom: "2026-01-01", filedTo: "2026-06-30" });

  it("walks the date index for the list, and answers the same cases as before", () => {
    // Act
    const plan = planList(ranged, "case_search");
    // Assert
    expect(plan.sql).toMatch(/\+program IN \(\?\)/);
    const shown = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" ");
    expect(shown).toMatch(/case_search_walk_filed/);
    const walked = (db.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
    const plain = (db.prepare(plan.sql.replace("+program", "program")).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
    expect(walked).toEqual(plain);
  });

  it("walks the dates with a first letter too: the letter is a test on each case, never an index", () => {
    // Live, Dec 8 2026: the employer directory's crawl, PERM filed on one April day under "A", oldest first, ran past
    // the 20 s deadline through the program, 18 times that morning.
    // Arrange
    const lettered = q({ ...ranged, letters: ["G"], sort: "filed-asc" });
    // Act
    const plan = planList(lettered, "case_search");
    // Assert
    expect(plan.sql).toMatch(/\+program IN \(\?\)/);
    const shown = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" ");
    expect(shown).toMatch(/case_search_walk_filed/);
    const walked = (db.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
    const plain = (db.prepare(plan.sql.replace("+program", "program")).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
    expect(walked).toEqual(plain);
    expect(plan.countSql).toMatch(/\+program IN/);
    expect((db.prepare(plan.countSql).get(...(plan.countArgs as never[])) as { n: number }).n).toBe(run(lettered).total);
  });

  it("sorts oldest first in the date index's own order when the range rules out a missing date", () => {
    // Live, Dec 8 2026: PERM under "A" for a year, oldest first, took 2.15 s, since "filed_on IS NULL" first in the order
    // made SQLite sort every case in the range; in the index's order it took 0.03 s.
    // Arrange
    const oldest = q({ ...ranged, letters: ["G"], sort: "filed-asc" });
    // Act
    const plan = planList(oldest, "case_search");
    // Assert
    expect(plan.sql).toMatch(/ORDER BY filed_on ASC, case_number ASC/);
    const shown = db.prepare(`EXPLAIN QUERY PLAN ${plan.sql}`).all(...plan.args).map((r) => String((r as { detail: string }).detail)).join(" ");
    expect(shown).not.toMatch(/TEMP B-TREE/);
    const got = (db.prepare(plan.sql).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number);
    const before = plan.sql.replace("ORDER BY filed_on ASC", "ORDER BY filed_on IS NULL, filed_on ASC");
    expect(got).toEqual((db.prepare(before).all(...plan.args) as { case_number: string }[]).map((r) => r.case_number));
    // No range: a case with no filing date still goes last.
    expect(planList(q({ programs: ["perm"], sort: "filed-asc" }), "case_search").sql).toMatch(/filed_on IS NULL, filed_on ASC/);
  });

  it("leaves a status as it was, and reads any other order through the range too", () => {
    expect(planList(q({ ...ranged, groups: ["approved"] }), "case_search").sql).not.toMatch(/\+program/);
    // The other date's order is planOtherDate's (range-by-its-own-date.test.ts); past its limit, the walk as before.
    expect(planList(q({ ...ranged, sort: "decided-desc" }), "case_search").sql).not.toMatch(/\+program/);
    expect(planList(q({ ...ranged, sort: "wage-desc" }), "case_search").sql).toMatch(/INDEXED BY case_search_walk_filed .*\+program/);
  });

  it("counts a range of a year or less along the dates, a longer one through the program", () => {
    // Live: a month 0.04 s walked against 0.69 s by the program; five years 0.82 against 0.61.
    expect(planList(ranged, "case_search").countSql).toMatch(/\+program IN/);
    const long = planList(q({ ...ranged, filedFrom: "2021-01-01" }), "case_search");
    expect(long.sql).toMatch(/\+program IN/);
    expect(long.countSql).not.toMatch(/\+program/);
    const n = (p: { countSql: string; countArgs: unknown[] }) => (db.prepare(p.countSql).get(...(p.countArgs as never[])) as { n: number }).n;
    expect(n(planList(ranged, "case_search"))).toBe(run(ranged).total);
  });
});

describe("the program chip on the LCA table (Dec 8 2026)", () => {
  it("is the search's own count, since every row there is an LCA, and the same number the grouping gave", () => {
    // Live, Dec 8 2026: a common word's program chip joined millions of matches to group them by program, over 25 s.
    // Arrange
    const lca = new DatabaseSync(":memory:");
    makeIndex(lca, [{ table: "lca_search", rows: ROWS.map((r) => ({ ...r, program: "lca" })) }]);
    const query = q({ programs: ["lca"], text: "acme" });
    // Act
    const plan = planFacets(query, "program", "lca_search");
    // Assert
    expect(plan.sql).not.toMatch(/GROUP BY/);
    const got = lca.prepare(plan.sql).all(...plan.args) as { value: string; n: number }[];
    const grouped = lca.prepare(
      "SELECT program AS value, COUNT(*) AS n FROM lca_search WHERE rowid IN (SELECT rowid FROM lca_search_text WHERE lca_search_text MATCH ?) GROUP BY program",
    ).all('"acme"*') as { value: string; n: number }[];
    expect(got.map((r) => [r.value, Number(r.n)])).toEqual(grouped.map((r) => [r.value, Number(r.n)]));
    expect(grouped.length).toBe(1);
    lca.close();
  });
});

describe("statuses in the agency's own words (Dec 9 2026)", () => {
  it("matches a word DOL spells two ways in either spelling", () => {
    const plan = planList(q({ statuses: ["CERTIFIED - EXPIRED"] }), "case_search");
    expect(plan.args).toEqual(expect.arrayContaining(["CERTIFIED - EXPIRED", "CERTIFIED-EXPIRED"]));
  });
});
