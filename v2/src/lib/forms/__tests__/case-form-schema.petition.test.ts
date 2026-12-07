/** The stage picker's warning on a case whose category needs no labor certification: its I-140 asks no certification. */
import { describe, expect, it } from "vitest";

import { validateStatusSelection } from "../case-form-schema";

describe("validateStatusSelection, a case with no PERM", () => {
  it("lets the I-140 stage stand without a certification", () => {
    expect(validateStatusSelection("i140", "working", { ebCategory: "EB-2-NIW" })).toEqual({ valid: true });
    expect(validateStatusSelection("i140", "filed", { ebCategory: "EB-1A" }).warning).toBe(
      'I-140 "Filed" selected but no I-140 filing date entered',
    );
  });

  it("still asks a PERM case for its certification first", () => {
    expect(validateStatusSelection("i140", "working", { ebCategory: "EB-2" }).warning).toBe(
      "I-140 stage selected but no ETA 9089 certification date entered",
    );
  });
});
