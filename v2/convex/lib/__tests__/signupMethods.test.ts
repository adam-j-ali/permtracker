import { describe, expect, it } from "vitest";

import { signupVerdict } from "../signupMethods";

/**
 * Sign-ups by method, the last week (Nov 30 2026: password sign-up failed from about Nov 8 to Nov 30 while Google
 * sign-ups went on, 21 to 0 in the last week, and nothing in the report said so). Warns when no password sign-up
 * landed while others kept coming: the sign-up form is the one place that signature points.
 */
describe("signupVerdict", () => {
  it("names each method's sign-ups in the week", () => {
    const v = signupVerdict({ days: 7, password: 3, google: 18 });
    expect(v.warn).toBe(false);
    expect(v.line).toBe("Sign-ups, 7 days: 18 with Google, 3 with a password");
  });

  it("warns when people sign up with Google but none with a password", () => {
    const v = signupVerdict({ days: 7, password: 0, google: 21 });
    expect(v.warn).toBe(true);
    expect(v.line).toBe(
      "Sign-ups, 7 days: 21 with Google and none with a password. Try a password sign-up: its bot check or code may be failing.",
    );
  });

  it("stays quiet on a slow week, when too few signed up at all to tell", () => {
    expect(signupVerdict({ days: 7, password: 0, google: 3 }).warn).toBe(false);
    expect(signupVerdict({ days: 7, password: 0, google: 0 }).warn).toBe(false);
  });

  it("warns the other way too: password sign-ups but no Google one in a busy week", () => {
    expect(signupVerdict({ days: 7, password: 9, google: 0 }).warn).toBe(true);
  });
});
