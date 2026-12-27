/**
 * One asylum case counts once in the totals, whether its owner shared a timeline, keeps it as a saved case or did both, and
 * whoever else keeps it, so "from at least five people" holds five people (lib/asylumTimeline.ts).
 *
 * @module
 */
import { describe, expect, it } from "vitest";
import rules from "../../scripts/data/asylum_figure_rules.json";
import { asylumCasesOnce, asylumTotalsRows, sameAsylumCase, savedAsylumOnce, type AsylumFacts, type AsylumSource, type SavedAsylum, type SharedAsylum } from "../lib/asylumTimeline";

const FACTS: AsylumFacts = {
  i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05",
  asylumDecidedOn: "2026-04-02", asylumOutcome: "referred", asylumOffice: "newark",
};
const WHOLE: SharedAsylum = { ipHash: "ip-1", mark: "timeline-1", ...FACTS };
/** A saved case, its own person, kept by one account. */
const saved = (over: Partial<SavedAsylum> = {}): SavedAsylum => ({ ...FACTS, person: "person-1", heldBy: ["account-1"], marks: ["case-1"], ...over });
const people = (rows: AsylumSource[]) => new Set(asylumTotalsRows(rows).map((r) => r.person)).size;

describe("one case, once", () => {
  it("is the same by two equal days, or by one with nothing against it", () => {
    expect(sameAsylumCase(WHOLE, saved())).toBe(true);
    expect(sameAsylumCase(WHOLE, saved({ asylumOffice: "boston", asylumInterviewOn: "2026-03-06" }))).toBe(true);
    expect(sameAsylumCase({ i589FiledOn: "2024-01-10" }, saved())).toBe(true);
    expect(sameAsylumCase({ i589FiledOn: "2024-01-10", asylumOffice: "boston" }, saved())).toBe(false);
    expect(sameAsylumCase({ i589FiledOn: "2024-01-11" }, saved({ asylumInterviewOn: undefined }))).toBe(false);
    expect(sameAsylumCase({ asylumOffice: "newark" }, saved())).toBe(false);
  });

  it("keeps the saved case's row, with what it lacks from the timeline, and one person", () => {
    const rows = asylumCasesOnce([{ ipHash: "ip-1", mark: "timeline-1", i589FiledOn: "2024-01-10", asylumInterviewOn: "2026-03-04" }], [saved({ asylumInterviewOn: undefined })]);
    expect(rows).toEqual([saved({ asylumInterviewOn: "2026-03-04", marks: ["case-1", "timeline-1"] })]);
  });

  it("never puts a saved case's facts on what somebody typed: five guesses at its day leave it one person's", () => {
    const day = "2024-01-10";
    // Each connection is first tied to a decoy case of its own, then types the one day it guessed.
    const decoys = [1, 2, 3, 4, 5].map((n): AsylumSource => ({ person: `decoy-${n}`, heldBy: [`account-decoy-${n}`], marks: [`decoy-${n}`], i589FiledOn: `2020-01-0${n}`, asylumInterviewOn: `2021-01-0${n}` }));
    const typed = [1, 2, 3, 4, 5].flatMap((n): SharedAsylum[] => [
      { ipHash: `ip-${n}`, mark: `sure-${n}`, i589FiledOn: `2020-01-0${n}`, asylumInterviewOn: `2021-01-0${n}` }, { ipHash: `ip-${n}`, mark: `guess-${n}`, i589FiledOn: day },
    ]);
    const rows = asylumCasesOnce(typed, [...decoys, saved()]);
    expect(rows.filter((r) => r.asylumOutcome || r.asylumOffice || r.asylumDecidedOn)).toEqual([saved()]);
    expect(people(rows.filter((r) => r.asylumOutcome))).toBe(1);
  });

  it("puts what one connection typed on one person's case at most, whether five accounts keep the five or one firm does", () => {
    for (const account of [(n: number) => `account-${n}`, () => "firm"]) {
      const five = [1, 2, 3, 4, 5].map((n): AsylumSource => ({ person: `person-${n}`, heldBy: [account(n)], marks: [`case-${n}`], i589FiledOn: `2024-01-0${n}` }));
      const typed = five.map((c): SharedAsylum => ({ ipHash: "ip-1", mark: `of ${c.person}`, i589FiledOn: c.i589FiledOn, asylumDecidedOn: "2026-04-02", asylumOutcome: "denied" }));
      const rows = asylumCasesOnce(typed, five);
      expect(people(rows.filter((r) => r.asylumOutcome))).toBe(1);
      expect(rows).toHaveLength(5);
      expect(people(rows)).toBe(5);
    }
  });

  it("counts a person who shared the same case from two places once, and the case once", () => {
    const rows = asylumCasesOnce([WHOLE, { ...WHOLE, ipHash: "ip-2", mark: "timeline-2" }], [saved()]);
    expect(rows).toEqual([saved({ marks: ["case-1", "timeline-1", "timeline-2"] })]);
  });

  it("counts a connection's other timelines as that one person's and its account's, and the account's other case as another's", () => {
    const early = { asylumBiometricsOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined };
    const rows = asylumCasesOnce([WHOLE, { ...WHOLE, ...early, i589FiledOn: "2020-05-01", asylumInterviewOn: "2021-05-01" }],
      [saved(), saved({ ...early, person: "person-2", i589FiledOn: "2019-01-01", asylumInterviewOn: "2019-06-01" })]);
    expect(rows.map((r) => [r.person, r.heldBy])).toEqual([["person-1", ["account-1"]], ["person-2", ["account-1"]], ["person-1", ["account-1"]]]);
  });

  it("never makes a firm's saved cases a figure with one connection's timelines, whichever cases they tell of", () => {
    const clients = [1, 2, 3, 4, 5].map((n) => saved({ person: `client-${n}`, heldBy: ["firm"], marks: [`case-${n}`], i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: `2024-02-0${n}`, asylumInterviewOn: `2026-03-0${n}`, asylumDecidedOn: `2026-04-0${n}` }));
    const told = (n: number): SharedAsylum => ({ ipHash: "the firm's", mark: `timeline-${n}`, i589FiledOn: `2022-05-0${n}`, asylumInterviewOn: `2023-06-0${n}`, asylumDecidedOn: `2023-07-0${n}`, asylumOutcome: "granted" });
    const ofClient = (n: number): SharedAsylum => ({ ipHash: "the firm's", mark: `client-timeline-${n}`, i589FiledOn: `2024-01-0${n}`, asylumInterviewOn: `2026-03-0${n}` });
    // Three of its clients, three of nobody saved, and every mix of the two.
    for (const [timelines, outside] of [[[1, 2, 3].map(ofClient), 0], [[1, 2, 3].map(told), 1], [[ofClient(1), told(1), told(2)], 0], [[told(1), ofClient(1), ofClient(2)], 0]] as const) {
      const rows = asylumTotalsRows(asylumCasesOnce(timelines, clients));
      const firm = rows.map((r) => r.heldBy).find((h) => rows.filter((r) => r.heldBy[0] === h[0]).length >= clients.length)![0]!;
      const others = new Set(rows.filter((r) => !r.heldBy.includes(firm)).map((r) => r.person));
      expect(others.size).toBe(outside);
      expect(others.size).toBeLessThan(rules.minOutside);
    }
  });

  it("counts a couple's two cases once each when one of them shared both", () => {
    const spouse = saved({ person: "person-2", i589FiledOn: "2024-03-10", asylumBiometricsOn: "2024-04-01", asylumInterviewOn: "2026-05-05", asylumDecidedOn: "2026-06-02" });
    const { person: _p, heldBy: _h, marks: _m, ...theirs } = spouse;
    const rows = asylumCasesOnce([WHOLE, { ...theirs, ipHash: "ip-1", mark: "timeline-2" }], [saved(), spouse]);
    expect(rows.map(({ marks: _marks, ...r }) => r)).toEqual([saved(), spouse].map(({ marks: _marks, ...r }) => r));
  });

  it("leaves strangers apart: four people who did both stay four, under the floor of five", () => {
    const four = [1, 2, 3, 4].map((n) => ({ ...WHOLE, ipHash: `ip-${n}`, i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: `2024-02-0${n}`, asylumInterviewOn: `2026-03-0${n}`, asylumDecidedOn: `2026-04-0${n}` }));
    const rows = asylumCasesOnce(four, four.map(({ ipHash: _ip, mark: _mark, ...t }, i) => ({ ...t, person: `person-${i}`, heldBy: [`account-${i}`], marks: [`case-${i}`] })));
    expect(rows).toHaveLength(4);
    expect(people(rows)).toBe(4);
  });

  it("marks a case by every copy and timeline that tells of it, so taking any back is seen", () => {
    const row = (rows: AsylumSource[], person: string) => [...rows.find((r) => r.person === person)!.marks].sort();
    const early = { i589FiledOn: "2020-05-01", asylumInterviewOn: undefined, asylumBiometricsOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined };
    const second = saved({ marks: ["case-2"], ...early });
    // One connection told both of a person's two cases: the second timeline fills the second case.
    const rows = asylumCasesOnce([WHOLE, { ...WHOLE, ...early, mark: "timeline-2", asylumInterviewOn: "2021-05-01" }], [saved(), second]);
    expect(rows).toHaveLength(2);
    expect(rows[1]!.asylumInterviewOn).toBe("2021-05-01");
    expect(rows[1]!.marks).toContain("timeline-2");
    expect(row([rows[0]!], "person-1")).toEqual(expect.arrayContaining(["case-1", "timeline-1"]));
    const [both] = savedAsylumOnce([saved({ receipt: "IOE0000000011" }), saved({ receipt: "IOE0000000011", heldBy: ["account-2"], marks: ["the firm's copy"] })]);
    expect(both!.marks).toEqual(["case-1", "the firm's copy"]);
    expect(asylumTotalsRows([both!])[0]!.marks).toEqual(both!.marks);
  });

  it("changes nothing where nobody did both", () => {
    const other = saved({ i589FiledOn: "2022-01-01", asylumBiometricsOn: "2022-02-02", asylumInterviewOn: "2023-01-01", asylumDecidedOn: "2023-02-01" });
    expect(asylumCasesOnce([WHOLE], [other])).toEqual([other, { ...FACTS, person: "ip-1", heldBy: ["ip-1"], marks: ["timeline-1"] }]);
    expect(asylumCasesOnce([], [other])).toEqual([other]);
  });
});

describe("a saved case several accounts keep", () => {
  const client = (over: Partial<SavedAsylum> = {}) => saved({ person: "client", heldBy: ["account-2"], marks: ["case-2"], ...over });

  it("counts once, from the copy holding most, and as held by them all", () => {
    const both = ["account-1", "account-2"];
    const thin = { asylumInterviewOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined };
    // By the receipt number, whatever the days say, and by the days where one copy has no number.
    for (const [a, b] of [[{ receipt: "IOE0000000011" }, { receipt: "IOE0000000011", i589FiledOn: "2024-01-11", asylumBiometricsOn: undefined }], [{ receipt: "IOE0000000011" }, thin], [{}, thin]]) {
      expect(savedAsylumOnce([client(b), saved(a)])).toEqual([saved({ heldBy: both, marks: ["case-1", "case-2"] })]);
    }
  });

  it("stays two where the receipt numbers differ, though every day is the same", () => {
    expect(savedAsylumOnce([saved({ receipt: "IOE0000000011" }), client({ receipt: "IOE0000000012" })])).toHaveLength(2);
  });

  it("stays two clients of one firm as soon as anything tells them apart, and gives the number up", () => {
    const second = saved({ person: "person-2", asylumInterviewOn: "2026-03-06", receipt: "IOE0000000012" });
    const rows = savedAsylumOnce([saved(), second]);
    expect(rows.map((r) => r.person)).toEqual(["person-1", "person-2"]);
    expect(JSON.stringify(rows)).not.toMatch(/IOE|receipt/);
    // A thin copy joins one of them, and never ties the two together.
    expect(savedAsylumOnce([client({ asylumInterviewOn: undefined, asylumDecidedOn: undefined }), saved(), second])).toHaveLength(2);
  });
});

describe("what the server is handed", () => {
  it("numbers the people and who holds each case, in this list alone", () => {
    const rows = asylumTotalsRows([saved(), saved({ person: "person-2", heldBy: ["account-1", "account-2"], asylumOffice: "boston" })]);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.person))).toEqual(new Set([1, 2]));
    const [boston, newark] = ["boston", "newark"].map((o) => rows.find((r) => r.office === o)!.heldBy);
    expect(boston).toHaveLength(2);
    expect(boston).toEqual(expect.arrayContaining(newark!));
    expect(JSON.stringify(rows)).not.toMatch(/account|person-|20\d\d-/);
  });
});
