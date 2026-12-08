import { describe, expect, it } from "vitest";

import { chipValues } from "../useFacets";

describe("chipValues", () => {
  const counted = { values: [{ value: "approved", n: 3 }], refused: [] };
  const uncounted = { values: null, refused: [] };

  it("shows no numbers when the newest answer wasn't counted, never the last search's", () => {
    expect(chipValues(uncounted, counted)).toBeUndefined();
  });

  it("shows the newest counts, and the last search's only while the new one loads", () => {
    expect(chipValues(counted, undefined)).toEqual(counted.values);
    expect(chipValues(undefined, counted)).toEqual(counted.values);
    expect(chipValues(undefined, undefined)).toBeUndefined();
  });
});
