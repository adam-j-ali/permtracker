import { describe, expect, it } from "vitest";
import fixture from "../../../../scripts/fixtures/address_names.json";
import { holdsAddress, printedEmployer } from "../addressNames";

describe("an email address is never a name", () => {
  it("answers as scripts/lib_address_names.py does", () => {
    for (const [printed, name] of fixture.cases) {
      expect(printedEmployer(printed), String(printed)).toBe(name);
      if (printed === name) expect(holdsAddress(printed)).toBe(false);
    }
  });
});
