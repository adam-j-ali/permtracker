import { afterEach, describe, expect, it } from "vitest";

import { clearGoogleStarted, googleDidNotFinish, markGoogleStarted } from "../googleAttempt";

afterEach(() => window.sessionStorage.clear());

describe("a Google sign-in that didn't finish", () => {
  it("is said once when the person comes back soon after starting it", () => {
    markGoogleStarted(1_000);
    expect(googleDidNotFinish(1_000 + 60_000)).toBe(true);
    expect(googleDidNotFinish(1_000 + 61_000)).toBe(false);
  });

  it("isn't said for an old attempt, a cleared one, or none", () => {
    markGoogleStarted(1_000);
    expect(googleDidNotFinish(1_000 + 16 * 60_000)).toBe(false);
    markGoogleStarted(1_000);
    clearGoogleStarted();
    expect(googleDidNotFinish(2_000)).toBe(false);
    expect(googleDidNotFinish(2_000)).toBe(false);
  });
});
