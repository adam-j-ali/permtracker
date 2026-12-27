/**
 * One asylum case counts once in the totals, whether its owner shared a timeline, keeps it as a saved case or did both, and
 * whoever else keeps it, so "from at least five people" holds five people (lib/asylumTimeline.ts).
 *
 * @module
 */
import { describe, expect, it } from "vitest";
import rules from "../../scripts/data/asylum_figure_rules.json";
import { asylumFactMarks } from "../caseFigures";
import {
  ASYLUM_FIELDS,
  asylumCasesOnce,
  asylumTotalsRows,
  sameAsylumCase,
  savedAsylumOnce,
  type AsylumFactMarks,
  type AsylumFacts,
  type AsylumSource,
  type AsylumTotalsRow,
  type SavedAsylum,
  type SharedAsylum,
} from "../lib/asylumTimeline";

const FACTS: AsylumFacts = {
  i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05",
  asylumDecidedOn: "2026-04-02", asylumOutcome: "referred", asylumOffice: "newark",
};
/** A mark for each fact, as asylumFactMarks in caseFigures.ts gives one: the telling, the fact and its value. */
const marked = (name: string, facts: AsylumFacts): AsylumFactMarks => Object.fromEntries(ASYLUM_FIELDS.filter((f) => facts[f]).map((f) => [f, `${name}:${f}:${facts[f]}`]));
const shared = (name: string, ipHash: string, facts: AsylumFacts = FACTS): SharedAsylum => ({ ipHash, ...facts, factMarks: marked(name, facts) });
const WHOLE = shared("timeline-1", "ip-1");
/** A saved case, its own person, kept by one account. */
const saved = (over: Partial<SavedAsylum> = {}, name = "case-1"): SavedAsylum => {
  const c = { ...FACTS, person: "person-1", heldBy: ["account-1"], ...over };
  return { ...c, factMarks: marked(name, c) };
};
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

  it("counts both as one person, and passes no fact from one to the other", () => {
    const told = shared("timeline-1", "ip-1", { i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05" });
    const own = saved({ asylumInterviewOn: undefined });
    const rows = asylumCasesOnce([told], [own]);
    expect(rows).toEqual([own, { i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05", person: "person-1", heldBy: ["account-1"], factMarks: told.factMarks }]);
    expect(people(rows)).toBe(1);
  });

  it("never makes five guesses at a day five people, or puts them on anyone else", () => {
    const day = "2024-01-10";
    // Each connection is first tied to a decoy case of its own, then types the one day it guessed.
    const decoys = [1, 2, 3, 4, 5].map((n): AsylumSource => saved({ person: `decoy-${n}`, heldBy: [`account-decoy-${n}`], i589FiledOn: `2020-01-0${n}`, asylumBiometricsOn: undefined, asylumInterviewOn: `2021-01-0${n}`, asylumDecidedOn: undefined, asylumOutcome: undefined, asylumOffice: undefined }, `decoy-${n}`));
    const typed = [1, 2, 3, 4, 5].flatMap((n) => [shared(`sure-${n}`, `ip-${n}`, { i589FiledOn: `2020-01-0${n}`, asylumInterviewOn: `2021-01-0${n}` }), shared(`guess-${n}`, `ip-${n}`, { i589FiledOn: day })]);
    const rows = asylumCasesOnce(typed, [...decoys, saved()]);
    expect(rows.filter((r) => r.asylumOutcome || r.asylumOffice || r.asylumDecidedOn)).toEqual([saved()]);
    expect(people(rows)).toBe(6);
  });

  it("counts what one connection typed as one person's, whether five accounts keep the five or one firm does", () => {
    for (const account of [(n: number) => `account-${n}`, () => "firm"]) {
      const five = [1, 2, 3, 4, 5].map((n): AsylumSource => saved({ person: `person-${n}`, heldBy: [account(n)], i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: undefined, asylumInterviewOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined, asylumOffice: undefined }, `case-${n}`));
      const typed = five.map((c, n) => shared(`typed-${n}`, "ip-1", { i589FiledOn: c.i589FiledOn, asylumDecidedOn: "2026-04-02", asylumOutcome: "denied" }));
      const rows = asylumCasesOnce(typed, five);
      expect(people(rows.filter((r) => r.asylumOutcome))).toBe(1);
      expect(people(rows)).toBe(5);
    }
  });

  it("counts a person who shared the same case from two places once", () => {
    const rows = asylumCasesOnce([WHOLE, shared("timeline-2", "ip-2")], [saved()]);
    expect(rows).toHaveLength(3);
    expect(people(rows)).toBe(1);
  });

  it("counts a connection's other timelines as that one person's and its account's, and the account's other case as another's", () => {
    const early = { asylumBiometricsOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined };
    const rows = asylumCasesOnce([WHOLE, shared("timeline-2", "ip-1", { ...FACTS, ...early, i589FiledOn: "2020-05-01", asylumInterviewOn: "2021-05-01" })],
      [saved(), saved({ ...early, person: "person-2", i589FiledOn: "2019-01-01", asylumInterviewOn: "2019-06-01" }, "case-2")]);
    expect(rows.map((r) => [r.person, r.heldBy])).toEqual([["person-1", ["account-1"]], ["person-2", ["account-1"]], ["person-1", ["account-1"]], ["person-1", ["account-1"]]]);
  });

  it("never makes a firm's saved cases a figure with one connection's timelines, whichever cases they tell of", () => {
    const clients = [1, 2, 3, 4, 5].map((n) => saved({ person: `client-${n}`, heldBy: ["firm"], i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: `2024-02-0${n}`, asylumInterviewOn: `2026-03-0${n}`, asylumDecidedOn: `2026-04-0${n}` }, `case-${n}`));
    const told = (n: number) => shared(`timeline-${n}`, "the firm's", { i589FiledOn: `2022-05-0${n}`, asylumInterviewOn: `2023-06-0${n}`, asylumDecidedOn: `2023-07-0${n}`, asylumOutcome: "granted" });
    const ofClient = (n: number) => shared(`client-timeline-${n}`, "the firm's", { i589FiledOn: `2024-01-0${n}`, asylumInterviewOn: `2026-03-0${n}` });
    // Three of its clients, three of nobody saved, and every mix of the two.
    for (const [timelines, outside] of [[[1, 2, 3].map(ofClient), 0], [[1, 2, 3].map(told), 1], [[ofClient(1), told(1), told(2)], 0], [[told(1), ofClient(1), ofClient(2)], 0]] as const) {
      const rows = asylumTotalsRows(asylumCasesOnce(timelines, clients));
      const firm = rows.map((r) => r.heldBy).find((h) => rows.filter((r) => r.heldBy[0] === h[0]).length >= clients.length)![0]!;
      const others = new Set(rows.filter((r) => !r.heldBy.includes(firm)).map((r) => r.person));
      expect(others.size).toBe(outside);
      expect(others.size).toBeLessThan(rules.minOutside);
    }
  });

  it("counts a couple as two people when one of them shared both", () => {
    const spouse = saved({ person: "person-2", i589FiledOn: "2024-03-10", asylumBiometricsOn: "2024-04-01", asylumInterviewOn: "2026-05-05", asylumDecidedOn: "2026-06-02" }, "case-2");
    const { person: _p, heldBy: _h, factMarks: _m, ...theirs } = spouse;
    const rows = asylumCasesOnce([WHOLE, shared("timeline-2", "ip-1", theirs)], [saved(), spouse]);
    expect(people(rows)).toBe(2);
  });

  it("leaves strangers apart: four people who did both stay four, under the floor of five", () => {
    const facts = [1, 2, 3, 4].map((n): AsylumFacts => ({ ...FACTS, i589FiledOn: `2024-01-0${n}`, asylumBiometricsOn: `2024-02-0${n}`, asylumInterviewOn: `2026-03-0${n}`, asylumDecidedOn: `2026-04-0${n}` }));
    const rows = asylumCasesOnce(facts.map((f, i) => shared(`timeline-${i}`, `ip-${i}`, f)), facts.map((f, i) => saved({ ...f, person: `person-${i}`, heldBy: [`account-${i}`] }, `case-${i}`)));
    expect(rows).toHaveLength(8);
    expect(people(rows)).toBe(4);
  });

  it("changes nothing where nobody did both", () => {
    const other = saved({ i589FiledOn: "2022-01-01", asylumBiometricsOn: "2022-02-02", asylumInterviewOn: "2023-01-01", asylumDecidedOn: "2023-02-01" });
    expect(asylumCasesOnce([WHOLE], [other])).toEqual([other, { ...FACTS, person: "ip-1", heldBy: ["ip-1"], factMarks: WHOLE.factMarks }]);
    expect(asylumCasesOnce([], [other])).toEqual([other]);
  });
});

/**
 * The attack: somebody shares a guess about a person, waits for the totals to be worked out, deletes the guess, and reads
 * from a figure coming down whether it matched. A figure comes down with any mark it holds, so what a guess leaves behind
 * must be the same whether it matched or not.
 */
describe("a guess shared and taken back", () => {
  /** Each thing a figure can use that holds a mark of this telling, and the marks. */
  const heldFrom = (rows: AsylumTotalsRow[], name: string) =>
    rows.flatMap((r) => Object.entries(r.factMarks).filter(([, marks]) => marks.some((m) => m.startsWith(`${name}:`))).map(([used, marks]) => [used, marks.filter((m) => m.startsWith(`${name}:`))]));

  it("leaves the same marks under the same figures whether the guess was right or wrong", () => {
    const victim = saved();
    for (const guessed of [FACTS, { i589FiledOn: FACTS.i589FiledOn, asylumInterviewOn: FACTS.asylumInterviewOn }, { i589FiledOn: FACTS.i589FiledOn }]) {
      const guess = shared("guess", "attacker", guessed);
      const right = heldFrom(asylumTotalsRows(asylumCasesOnce([guess], [victim])), "guess");
      const wrong = heldFrom(asylumTotalsRows(asylumCasesOnce([guess], [saved({ i589FiledOn: "2023-01-01", asylumInterviewOn: "2025-01-01" })])), "guess");
      expect(right).toEqual(wrong);
    }
  });

  it("leaves the saved case's own rows as they were", () => {
    const [alone] = asylumTotalsRows(asylumCasesOnce([], [saved()]));
    expect(asylumTotalsRows(asylumCasesOnce([shared("guess", "attacker")], [saved()]))).toContainEqual(alone);
  });
});

describe("a mark for each fact used", () => {
  const rowOf = (over: AsylumFacts) => asylumTotalsRows([saved(over)])[0]!.factMarks;

  it("is under each wait that reads the fact, the office and the outcome", () => {
    const marks = rowOf({});
    expect(Object.keys(marks).sort()).toEqual(["filedToDecision", "filedToFingerprints", "filedToInterview", "interviewToDecision", "office", "outcome"]);
    expect(marks.filedToInterview).toEqual(["case-1:i589FiledOn:2024-01-10", "case-1:asylumInterviewOn:2026-03-05"]);
  });

  it("adds a later step without touching the others, and changes only what reads a changed date", () => {
    const before = rowOf({ asylumDecidedOn: undefined, asylumOutcome: undefined });
    expect(rowOf({})).toMatchObject(before);
    const corrected = rowOf({ asylumInterviewOn: "2026-03-06" });
    expect(corrected.filedToFingerprints).toEqual(rowOf({}).filedToFingerprints);
    expect(corrected.filedToDecision).toEqual(rowOf({}).filedToDecision);
    expect(corrected.filedToInterview).not.toEqual(rowOf({}).filedToInterview);
  });
});

describe("the mark itself", () => {
  it("is one for each fact given, made from the telling, the fact and its value", async () => {
    const before = await asylumFactMarks("case-a", { i589FiledOn: "2024-01-10" });
    const later = await asylumFactMarks("case-a", { i589FiledOn: "2024-01-10", asylumInterviewOn: "2026-03-05" });
    expect(Object.keys(later)).toEqual(["i589FiledOn", "asylumInterviewOn"]);
    expect(later.i589FiledOn).toBe(before.i589FiledOn);
    expect((await asylumFactMarks("case-a", { i589FiledOn: "2024-01-11" })).i589FiledOn).not.toBe(before.i589FiledOn);
    expect((await asylumFactMarks("case-b", { i589FiledOn: "2024-01-10" })).i589FiledOn).not.toBe(before.i589FiledOn);
    expect((await asylumFactMarks("case-a", { asylumInterviewOn: "2024-01-10" })).asylumInterviewOn).not.toBe(before.i589FiledOn);
    expect(before.i589FiledOn).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("a saved case several accounts keep", () => {
  const client = (over: Partial<SavedAsylum> = {}) => saved({ person: "client", heldBy: ["account-2"], ...over }, "case-2");

  it("counts as one person, held by them all, each copy with its own facts", () => {
    const both = ["account-1", "account-2"];
    const thin = { asylumInterviewOn: undefined, asylumDecidedOn: undefined, asylumOutcome: undefined };
    // By the receipt number, whatever the days say, and by the days where one copy has no number.
    for (const [a, b] of [[{ receipt: "IOE0000000011" }, { receipt: "IOE0000000011", i589FiledOn: "2024-01-11", asylumBiometricsOn: undefined }], [{ receipt: "IOE0000000011" }, thin], [{}, thin]]) {
      const rows = savedAsylumOnce([client(b), saved(a)]);
      expect(rows.map((r) => [r.person, r.heldBy])).toEqual([["person-1", both], ["person-1", both]]);
      expect(rows.map((r) => r.factMarks)).toEqual([saved(a).factMarks, client(b).factMarks]);
    }
  });

  it("stays two where the receipt numbers differ, though every day is the same", () => {
    expect(people(savedAsylumOnce([saved({ receipt: "IOE0000000011" }), client({ receipt: "IOE0000000012" })]))).toBe(2);
  });

  it("stays two clients of one firm as soon as anything tells them apart, and gives the number up", () => {
    const second = saved({ person: "person-2", asylumInterviewOn: "2026-03-06", receipt: "IOE0000000012" });
    const rows = savedAsylumOnce([saved(), second]);
    expect(rows.map((r) => r.person)).toEqual(["person-1", "person-2"]);
    expect(JSON.stringify(rows)).not.toMatch(/IOE|receipt/);
    // A thin copy joins one of them, and never ties the two together.
    expect(people(savedAsylumOnce([client({ asylumInterviewOn: undefined, asylumDecidedOn: undefined }), saved(), second]))).toBe(2);
  });
});

describe("what the server is handed", () => {
  it("numbers the people and who holds each case, in this list alone", () => {
    const rows = asylumTotalsRows([saved(), saved({ person: "person-2", heldBy: ["account-1", "account-2"], asylumOffice: "boston" }, "case-2")]);
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.person))).toEqual(new Set([1, 2]));
    const [boston, newark] = ["boston", "newark"].map((o) => rows.find((r) => r.office === o)!.heldBy);
    expect(boston).toHaveLength(2);
    expect(boston).toEqual(expect.arrayContaining(newark!));
    expect(JSON.stringify(rows.map(({ factMarks: _marks, ...r }) => r))).not.toMatch(/account|person-|20\d\d-/);
  });
});
