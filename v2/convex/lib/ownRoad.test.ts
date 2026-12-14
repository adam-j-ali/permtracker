import { describe, expect, it } from "vitest";

import { familyRoads, ownRoadsInOrder, pickOwnRoad } from "./ownRoad";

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
