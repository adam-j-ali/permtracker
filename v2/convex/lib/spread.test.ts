import { describe, expect, it } from "vitest";

import { spreadOf } from "./spread";

/** The same cases and answers scripts/test_lib_reported_summary.py holds the build to. */
describe("the average and nine in ten beside a median", () => {
  const thirty = Array.from({ length: 30 }, (_, i) => 30 - i);

  it("says nothing under the floor, and counts both from it", () => {
    expect(spreadOf(thirty.slice(1))).toEqual({});
    expect(spreadOf(thirty)).toEqual({ mean: 16, p90: 27 });
  });
});
