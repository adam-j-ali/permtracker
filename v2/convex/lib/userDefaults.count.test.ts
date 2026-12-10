import { describe, expect, it } from "vitest";
import type { Id } from "../_generated/dataModel";
import { buildDefaultProfile, COUNT_CASES_DEFAULT_FROM } from "./userDefaults";

const U = "u1" as Id<"users">;

describe("counting a saved case in the public figures, by default", () => {
  it("is on for an account made from December 10, 2026", () => {
    expect(buildDefaultProfile(U, { accountMadeAt: COUNT_CASES_DEFAULT_FROM }).countCaseDates).toBe(true);
  });
  it("stays as it was for an account made before, even when its profile is made later", () => {
    expect(buildDefaultProfile(U, { accountMadeAt: COUNT_CASES_DEFAULT_FROM - 1 }).countCaseDates).toBeUndefined();
  });
  it("is never on when the account's own day isn't known", () => {
    expect(buildDefaultProfile(U).countCaseDates).toBeUndefined();
  });
});
