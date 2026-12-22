import { describe, expect, it } from "vitest";

import { nameSourcesIn, sourceNames } from "../sourceNames";

describe("the private names of the comparison's sources", () => {
  it("swaps a named letter everywhere in a report and leaves the rest", () => {
    const names = sourceNames('{"C":"Example\'s method"}');
    expect(nameSourcesIn({ sections: [{ lines: ["Scorecard, Rival C: closer. Rival A: tied."], count: 3 }] }, names)).toEqual({
      sections: [{ lines: ["Scorecard, Example's method: closer. Rival A: tied."], count: 3 }],
    });
  });

  it("keeps the letters when the names are unset or unreadable", () => {
    for (const raw of [undefined, "", "not json", "[]", '{"C":""}', '{"c":"x"}', '{"C":5}']) {
      expect(nameSourcesIn("Rival C", sourceNames(raw ?? "")), String(raw)).toBe("Rival C");
    }
  });
});
