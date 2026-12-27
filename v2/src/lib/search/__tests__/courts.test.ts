import { DatabaseSync } from "node:sqlite";
import { afterAll, describe, expect, it } from "vitest";

import {
  courtDecisions,
  courtNameLabel,
  EMPTY_COURT,
  markShared,
  planCourts,
  readCourtAsk,
  type CourtAsk,
  type CourtName,
  type CourtReader,
} from "@/lib/search/courts";
import { parseSearch, searchToParams } from "@/lib/search/query";
import { COUNT_NAMES, COUNT_ROWS, makeCounts } from "./courtsFixture";

/**
 * The immigration courts' decision counts as the master search reads them: what a group's decisions and shares are,
 * the floor under which no share shows, which copy of the counts a question reads, and that nothing a request sends is
 * ever written into a statement. Every figure below is worked out by hand from the nine rows in courtsFixture.ts.
 */

const db = new DatabaseSync(":memory:");
makeCounts(db);
afterAll(() => db.close());

const read: CourtReader = async (sql, args) => db.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
const names: CourtName[] = COUNT_NAMES.map(([dim, code, name]) => ({ dim: dim as CourtName["dim"], code, name }));

const ask = (over: Partial<CourtAsk> & { filters?: Partial<CourtAsk["filters"]> } = {}): CourtAsk => ({
  ...EMPTY_COURT,
  on: true,
  ...over,
  filters: { ...EMPTY_COURT.filters, ...(over.filters ?? {}) },
});
const answer = (a: CourtAsk, text: string | null = null, page = 1, per = 25) => courtDecisions(a, text, names, page, per, read);

describe("the court decision counts", () => {
  it("count every decision, and share over the decisions EOIR's outcome table sorts", async () => {
    const got = await answer(ask());
    expect(got.groups).toBe(1);
    expect(got.total.decisions).toBe(31);
    // The credible fear review's 7 have no outcome, so the shares are over 24.
    expect(got.total.sorted).toBe(24);
    expect(got.total.outcomes).toEqual({ removal: 14, protection: 2, relief: 2, voluntary_departure: 5, terminated: 1, other: 0 });
    expect(got.total.removedInAbsentia).toBe(7);
    expect(got.total.shares.removed).toBeCloseTo(14 / 24);
    expect(got.total.shares.reliefOrProtection).toBeCloseTo(4 / 24);
    expect(got.total.shares.inAbsentia).toBeCloseTo(7 / 24);
    // Represented is EOIR's measure: in absentia orders and terminations left out (16), an EOIR-28 on file in 12.
    expect([got.total.represented, got.total.representedOf]).toEqual([12, 16]);
    expect(got.total.shares.represented).toBeCloseTo(0.75);
  });

  it("group by any mix, each row its own sums, and hold back a share under ten decisions", async () => {
    const got = await answer(ask({ group: ["fy", "judge"], filters: { fy: ["2026"] }, sort: { key: "judge", dir: "asc" } }));
    expect(got.groups).toBe(2);
    expect(got.rows.map((r) => [r.key.fy, r.key.judge, r.decisions, r.sorted])).toEqual([
      ["2026", "J1", 12, 12],
      ["2026", "J2", 16, 9],
    ]);
    expect(got.rows[0]!.shares.removed).toBeCloseTo(9 / 12);
    // 16 decisions, but only 9 in the cases EOIR's outcome table sorts: counted, never shared.
    expect(got.rows[1]!.shares).toEqual({ removed: null, reliefOrProtection: null, voluntaryDeparture: null, terminated: null, inAbsentia: null, represented: null });
    expect(got.total.decisions).toBe(28);
  });

  it("sort by any column both ways, a share held back last either way", async () => {
    const down = await answer(ask({ group: ["judge"], filters: { fy: ["2026"] }, sort: { key: "removed", dir: "desc" } }));
    const up = await answer(ask({ group: ["judge"], filters: { fy: ["2026"] }, sort: { key: "removed", dir: "asc" } }));
    expect(down.rows.map((r) => r.key.judge)).toEqual(["J1", "J2"]);
    expect(up.rows.map((r) => r.key.judge)).toEqual(["J1", "J2"]);
    // A name sorts by the name EOIR prints, never the code.
    const byName = await answer(ask({ group: ["nationality"], sort: { key: "nationality", dir: "desc" } }));
    expect(byName.rows.map((r) => r.key.nationality)).toEqual(["MX", "HO"]);
    const most = await answer(ask({ group: ["court"] }));
    expect(most.rows.map((r) => [r.key.court, r.decisions])).toEqual([
      ["MIA", 17],
      ["ATL", 14],
    ]);
  });

  it("list a value with none recorded last, whichever way its column is sorted", async () => {
    const blank = new DatabaseSync(":memory:");
    makeCounts(blank, [...COUNT_ROWS, [2026, "", "", "removal", 0, 0, "", "RMV", "", 50]]);
    const inBlank: CourtReader = async (sql, args) => blank.prepare(sql).all(...(args as never[])) as Record<string, unknown>[];
    const order = async (dir: "asc" | "desc", dim: "court" | "judge") =>
      (await courtDecisions(ask({ group: [dim], sort: { key: dim, dir } }), null, names, 1, 25, inBlank)).rows.map((r) => r.key[dim]);
    expect(await order("asc", "court")).toEqual(["ATL", "MIA", ""]);
    expect(await order("desc", "court")).toEqual(["MIA", "ATL", ""]);
    expect(await order("asc", "judge")).toEqual(["J1", "J2", ""]);
    expect(await order("desc", "judge")).toEqual(["J2", "J1", ""]);
    blank.close();
  });

  it("name two values with the same name apart, and EOIR's own stand-ins in words", () => {
    const marked = markShared([
      { dim: "court", code: "ANN", name: "ANNANDALE, VIRGINIA" },
      { dim: "court", code: "WAS", name: "ANNANDALE, VIRGINIA" },
      { dim: "court", code: "MIA", name: "MIAMI, FLORIDA" },
      { dim: "court", code: "OIT", name: "OIT SD Test, VA" },
      { dim: "judge", code: "AAA", name: "<All Judges>" },
      { dim: "nationality", code: "NN", name: "NO NATIONALITY" },
      { dim: "nationality", code: "IU", name: "IN ABSENTIA/UNKNOWN" },
      { dim: "nationality", code: "NO", name: "NORWAY" },
    ]);
    expect(marked.map(courtNameLabel)).toEqual([
      "Annandale, Virginia (court code ANN)",
      "Annandale, Virginia (court code WAS)",
      "Miami, Florida",
      "EOIR's test court",
      "No single judge",
      "No nationality",
      "In absentia or unknown",
      "Norway",
    ]);
  });

  it("filter by one value or several of any dimension, alone or together", async () => {
    expect((await answer(ask({ filters: { judge: ["J1"] } }))).total.decisions).toBe(13);
    expect((await answer(ask({ filters: { court: ["ATL", "MIA"], custody: ["D"] } }))).total.decisions).toBe(14);
    expect((await answer(ask({ filters: { outcome: ["removal"], absentia: ["yes"] } }))).total.decisions).toBe(7);
    expect((await answer(ask({ filters: { represented: ["no"], case_type: ["RMV"] } }))).total.decisions).toBe(12);
    // Both yes and no is every decision.
    expect((await answer(ask({ filters: { absentia: ["yes", "no"] } }))).total.decisions).toBe(31);
    expect((await answer(ask({ filters: { fy: ["2025"], nationality: ["MX"] } }))).total.decisions).toBe(1);
  });

  it("find a court, judge or nationality by any part of its name", async () => {
    expect((await answer(ask({ filters: { judge: ["~garc"] } }))).total.decisions).toBe(13);
    // The search box's words: each word in some name of the row (Miami's court, Honduran nationals).
    expect((await answer(ask(), "honduras miami")).total.decisions).toBe(12);
    expect((await answer(ask(), "smith")).total.decisions).toBe(18);
    const none = await answer(ask(), "zzzz");
    expect(none.total.decisions).toBe(0);
    expect(none.refused).toEqual(['No court, judge, nationality or case type has "zzzz" in its name']);
    const nobody = await answer(ask({ filters: { judge: ["~nobody"] } }));
    expect([nobody.groups, nobody.refused]).toEqual([0, ['No judge has "nobody" in its name']]);
  });

  it("read the smallest copy of the counts that holds every dimension asked", () => {
    const table = (a: CourtAsk, text: string | null = null) => planCourts(a, text, names, 1, 25).table;
    expect(table(ask({ group: ["fy", "court", "outcome"] }))).toBe("eoir_decision_counts_courts");
    expect(table(ask({ group: ["judge"] }))).toBe("eoir_decision_counts_no_nationality");
    expect(table(ask({ filters: { nationality: ["MX"] } }))).toBe("eoir_decision_counts_no_judge");
    expect(table(ask({ group: ["judge"], filters: { nationality: ["MX"] } }))).toBe("eoir_decision_counts");
    // Words that name only a court need no judge or nationality.
    expect(table(ask(), "miami")).toBe("eoir_decision_counts_courts");
    expect(table(ask(), "garcia")).toBe("eoir_decision_counts_no_nationality");
  });

  it("answer the same whichever copy is read", async () => {
    const byCourt = await answer(ask({ group: ["court", "fy"] }));
    const viaFull = await answer(ask({ group: ["court", "fy"], filters: { judge: ["J1", "J2"], nationality: ["HO", "MX"] } }));
    expect(viaFull.rows).toEqual(byCourt.rows);
  });

  it("page at most what was asked", async () => {
    const one = await answer(ask({ group: ["court", "judge"] }), null, 2, 1);
    expect([one.rows.length, one.groups]).toEqual([1, 4]);
  });

  it("never write a request's value into a statement", () => {
    const evil = "x' OR 1=1 --";
    const plan = planCourts(ask({ filters: { court: ["ATL"], judge: [`~${evil}`] } }), evil, names, 1, 25);
    expect(plan.sql).not.toContain(evil);
    expect(plan.sql).not.toContain("ATL");
    expect(plan.args).toContain("ATL");
  });
});

describe("the courts in a search's address", () => {
  const read = (qs: string) => parseSearch(new URLSearchParams(qs));

  it("picks the courts beside DOL's programs or alone, and writes them back the same", () => {
    const { query, refused } = read("programs=perm,courts&group_by=court,fy&judge=J1&court_sort=removed-asc");
    expect(refused).toEqual([]);
    expect(query.programs).toEqual(["perm"]);
    expect(query.court).toMatchObject({ on: true, group: ["court", "fy"], sort: { key: "removed", dir: "asc" } });
    expect(query.court.filters.judge).toEqual(["J1"]);
    expect(parseSearch(searchToParams(query)).query).toEqual(query);
  });

  it("a court's own filter picks the courts, and a name's words keep their comma", () => {
    const { query } = read("nationality=~korea, south&in_absentia=yes");
    expect(query.court.on).toBe(true);
    expect(query.programs).toEqual([]);
    expect(query.court.filters.nationality).toEqual(["~korea, south"]);
    expect(parseSearch(searchToParams(query)).query.court).toEqual(query.court);
  });

  it("refuses, in words, a grouping, an order or a value it can't use, and never a DOL program", () => {
    const refused: string[] = [];
    const got = readCourtAsk(new URLSearchParams("group_by=fy;drop table x,judge&court_sort=fy-desc&court_fy=26&represented=maybe"), true, [null, null], refused);
    expect(got.group).toEqual(["judge"]);
    expect(got.sort).toEqual({ key: "decisions", dir: "desc" });
    expect(got.filters.fy).toEqual([]);
    expect(got.filters.represented).toEqual([]);
    expect(refused).toHaveLength(4);
    expect(read("programs=courts").query.programs).toEqual([]);
  });
});
