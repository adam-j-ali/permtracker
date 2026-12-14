import { describe, expect, it } from "vitest";

import { familyRoads, ownRoadsInOrder, pickOwnRoad, ROAD_ASK_LATER_DAYS, roadAskOf } from "./ownRoad";

/**
 * A person's own road among the cases an account holds: the one marked as theirs, or else their only case. The sample,
 * a household member's case and a duplicate are never it, and several unmarked cases are never guessed at.
 */
describe("pickOwnRoad", () => {
  const own = (id: string, at: number, extra: Record<string, unknown> = {}) => ({ _id: id, _creationTime: at, ...extra });

  it("takes the case marked as the road, among several", () => {
    const road = own("b", 2, { ownRoad: true as const });
    expect(pickOwnRoad([own("a", 1), road, own("c", 3)])).toBe(road);
  });

  it("takes the person's only case when none is marked", () => {
    const only = own("a", 1);
    expect(pickOwnRoad([only])).toBe(only);
  });

  it("guesses at nothing when several cases are unmarked", () => {
    expect(pickOwnRoad([own("a", 1), own("b", 2)])).toBeNull();
  });

  it("never takes the sample, a household member's case or a duplicate", () => {
    const only = own("mine", 4);
    const cases = [
      own("sample", 1, { isSample: true }),
      own("spouse", 2, { householdRole: "spouse" }),
      own("dupe", 3, { duplicateOf: "mine" }),
      only,
    ];
    expect(pickOwnRoad(cases)).toBe(only);
    expect(pickOwnRoad(cases.slice(0, 3))).toBeNull();
  });

  it("takes the oldest marked case when two are marked", () => {
    const first = own("a", 1, { ownRoad: true as const });
    expect(pickOwnRoad([own("b", 2, { ownRoad: true as const }), first])).toBe(first);
  });
});

/**
 * Every road an account keeps, in the order the weekly email shows them: the person's own (the road shown first),
 * then a spouse's, then each child's.
 */
describe("ownRoadsInOrder and familyRoads", () => {
  const own = (id: string, at: number, extra: Record<string, unknown> = {}) => ({ _id: id, _creationTime: at, ...extra });

  it("puts the road the person marked first, then their other roads oldest first", () => {
    const older = own("older", 1);
    const marked = own("marked", 3, { ownRoad: true as const });
    const newer = own("newer", 2);
    expect(ownRoadsInOrder([marked, newer, older])).toEqual([marked, older, newer]);
  });

  it("takes a spouse's road before a child's, children oldest first, and never the person's own", () => {
    const second = own("second", 3, { householdRole: "child" });
    const first = own("first", 2, { householdRole: "child" });
    const spouse = own("spouse", 4, { householdRole: "spouse" });
    expect(familyRoads([own("mine", 1), second, spouse, first])).toEqual([spouse, first, second]);
  });

  it("never takes a family member's sample, duplicate or H-1B case", () => {
    expect(
      familyRoads([
        own("sample", 1, { householdRole: "spouse", isSample: true }),
        own("dupe", 2, { householdRole: "spouse", duplicateOf: "x" }),
        own("h1b", 3, { householdRole: "spouse", caseType: "h1b" }),
      ]),
    ).toEqual([]);
  });
});

/**
 * Accounts made before the waiting side held cases with no mark saying which is the person's own (88 on Dec 12 2026):
 * each is asked once which case it is, with a way to say later or none, and nothing is ever moved without the answer.
 */
describe("roadAskOf", () => {
  const own = (id: string, at: number, extra: Record<string, unknown> = {}) => ({ _id: id, _creationTime: at, ...extra });
  const NOW = Date.UTC(2026, 11, 14);
  const DAY = 86_400_000;

  it("asks about the one unmarked case", () => {
    // Arrange
    const only = own("a", 1);
    // Act
    const ask = roadAskOf([only], undefined, NOW);
    // Assert
    expect(ask).toEqual({ kind: "one", cases: [only] });
  });

  it("asks which one among several, oldest first", () => {
    const a = own("a", 1);
    const b = own("b", 2);
    expect(roadAskOf([b, a], undefined, NOW)).toEqual({ kind: "pick", cases: [a, b] });
  });

  it("asks nothing once a case is marked as the road or as the person's own", () => {
    expect(roadAskOf([own("a", 1), own("b", 2, { ownRoad: true as const })], undefined, NOW).kind).toBe("none");
    expect(roadAskOf([own("a", 1), own("b", 2, { ownCase: true })], undefined, NOW).kind).toBe("none");
  });

  it("never asks about the sample, a family member's case, a duplicate or an H-1B", () => {
    const cases = [
      own("sample", 1, { isSample: true }),
      own("spouse", 2, { householdRole: "spouse" }),
      own("copy", 3, { duplicateOf: "x" }),
      own("visa", 4, { ownVisa: true }),
      own("h1b", 5, { caseType: "h1b" }),
    ];
    expect(roadAskOf(cases, undefined, NOW).kind).toBe("none");
  });

  it("asks nothing after an answer of chosen or none", () => {
    expect(roadAskOf([own("a", 1)], { answer: "chosen", at: NOW - DAY }, NOW).kind).toBe("none");
    expect(roadAskOf([own("a", 1)], { answer: "none", at: NOW - 400 * DAY }, NOW).kind).toBe("none");
  });

  it("asks again a while after later, never sooner", () => {
    const later = (days: number) => ({ answer: "later" as const, at: NOW - days * DAY });
    expect(roadAskOf([own("a", 1)], later(ROAD_ASK_LATER_DAYS - 1), NOW).kind).toBe("none");
    expect(roadAskOf([own("a", 1)], later(ROAD_ASK_LATER_DAYS), NOW).kind).toBe("one");
  });
});
