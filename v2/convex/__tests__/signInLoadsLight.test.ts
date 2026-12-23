/**
 * Convex loads a function's whole file, and everything that file imports, each time it starts cold. Sign-in and the
 * hourly session refresh both start from convex/auth.ts, so an email renderer imported there costs every returning
 * person about two seconds. A part only a code email needs is loaded when one is sent (`await import`).
 */
import { describe, expect, it } from "vitest";

import { reaches } from "../../test-utils/convexImports";

const HEAVY = /^(react-email|react-dom|react|resend|@react-email\/|prettier)/;

describe("what sign-in loads", () => {
  it("reaches no email renderer or mail client", () => {
    expect(reaches("convex/auth.ts", HEAVY)).toEqual([]);
  });

  it("would see one: the welcome email's file reaches the renderer", () => {
    expect(reaches("convex/welcomeEmail.ts", HEAVY).length).toBeGreaterThan(0);
  });
});
