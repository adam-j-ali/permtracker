import { describe, expect, it } from "vitest";

import { holdAnswer, holdsAt, parseVisaHolds, postHoldWords, type HoldGroup, type VisaHolds } from "../visaHolds";

const figures = { people: 40, approved: 20, approvedMedian: 26, median: 90, byDay: [{ day: 30, share: 0.25 }, { day: 90, share: 0.5 }] };
const few: HoldGroup = { id: "hyderabad", people: 19, approved: null, approvedMedian: null, median: null, byDay: [] };
const holds: VisaHolds = {
  ...figures,
  asOf: "2026-12-22",
  since: "2024-12-22",
  floor: 5,
  passport: { people: 6, median: 4 },
  groups: { visa: [], post: [{ id: "chennai", ...figures }, few], reason: [] },
};

describe("how long a 221(g) lasted", () => {
  it("reads the stored figures, and nothing from a document missing a part", () => {
    expect(parseVisaHolds(JSON.stringify(holds))).toEqual(holds);
    expect(parseVisaHolds(null)).toBeNull();
    expect(parseVisaHolds("{")).toBeNull();
    expect(parseVisaHolds(JSON.stringify({ ...holds, groups: { visa: [] } }))).toBeNull();
    expect(parseVisaHolds(JSON.stringify({ ...holds, byDay: [{ day: 30, share: 25 }] }))).toBeNull();
  });

  it("never gives the wait of the people approved without the people still waiting", () => {
    const said = holdAnswer(holds)!;
    expect(said).toContain("26 days");
    expect(said).toContain("still waiting");
    expect(said).toContain("by day 90");
    expect(holdAnswer(few)).toBeNull();
  });

  it("gives no time for a consulate with too few approvals", () => {
    expect(postHoldWords(holdsAt(holds, "chennai")!)).toContain("26 days");
    expect(postHoldWords(holdsAt(holds, "hyderabad")!)).toMatch(/19 people.*Too few/);
    expect(holdsAt(holds, "toronto")).toBeNull();
    expect(holdsAt(null, "chennai")).toBeNull();
  });
});
