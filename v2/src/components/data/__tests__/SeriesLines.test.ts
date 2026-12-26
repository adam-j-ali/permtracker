import { describe, expect, it } from "vitest";

import { namedDates } from "../SeriesLines";

describe("namedDates", () => {
  it("names every date where they fit, and the newest always", () => {
    expect(namedDates(5, 600)).toEqual([0, 1, 2, 3, 4]);
    expect(namedDates(1, 270)).toEqual([0]);
  });

  it("never sets two names closer than a name's width, at any width or count", () => {
    for (const room of [208, 270, 480, 560, 816])
      for (const n of [2, 10, 26, 78, 130]) {
        const kept = namedDates(n, room);
        const at = kept.map((i) => Math.min(room - 28, Math.max(28, ((i + 0.5) / n) * room)));
        expect(kept.at(-1)).toBe(n - 1);
        expect(kept.length).toBeGreaterThan(1);
        for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]!).toBeGreaterThanOrEqual(64);
      }
  });
});
