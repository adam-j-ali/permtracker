import { describe, expect, it } from "vitest";

import { cutoffLabel as extensionCutoffLabel } from "../../../extension/src/answers";
import { cutoffLabel } from "../bulletinNext";
import { parseCutoff } from "@/lib/perm";

// The extension says a bulletin cell with its own copy of cutoffLabel, because the bulletin module reads the whole
// PERM library and an extension bundle has no use for it. Held here to the bulletin pages' words for every kind of
// cell (here, not in extension/__tests__, whose typecheck can't open the PERM library).
describe("the extension's bulletin cell words", () => {
  it("match the bulletin pages' own", () => {
    for (const cell of ["01FEB13", "15JAN98", "31DEC25", "C", "U", "garbage", undefined]) {
      expect(extensionCutoffLabel(parseCutoff(cell))).toBe(cutoffLabel(parseCutoff(cell)));
    }
  });
});
