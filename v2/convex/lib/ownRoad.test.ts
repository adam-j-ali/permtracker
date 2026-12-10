import { describe, expect, it } from "vitest";

import { pickOwnRoad } from "./ownRoad";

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
