/** A tab whose session ended in another tab or on another device goes to sign-in, once, and keeps the way back. */
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ token: "jwt" as string | null, isSigningOut: false, beginSignOut: vi.fn() }));
vi.mock("@convex-dev/auth/react", () => ({ useAuthToken: () => auth.token }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: auth.isSigningOut, beginSignOut: auth.beginSignOut }) }));

import { SignedOutElsewhere } from "../SignedOutElsewhere";

const real = window.location;
let went: string[] = [];

beforeEach(() => {
  auth.token = "jwt";
  auth.isSigningOut = false;
  auth.beginSignOut.mockReset();
  went = [];
  Object.defineProperty(window, "location", {
    configurable: true,
    value: { pathname: "/cases/k1/edit", search: "", hash: "", set href(to: string) { went.push(to); } },
  });
});
afterEach(() => void Object.defineProperty(window, "location", { configurable: true, value: real }));

describe("a tab signed out somewhere else", () => {
  it("goes to sign-in with this page to come back to, and keeps the half-entered case", () => {
    const { rerender } = render(<SignedOutElsewhere />);
    expect(went).toEqual([]);
    auth.token = null;
    rerender(<SignedOutElsewhere />);
    rerender(<SignedOutElsewhere />);
    expect(went).toEqual(["/login?expired=1&next=%2Fcases%2Fk1%2Fedit"]);
    // "idle" keeps the draft; any other sign-out takes it away.
    expect(auth.beginSignOut.mock.calls).toEqual([["idle"]]);
  });

  it("leaves this tab's own sign-out to go where it goes", () => {
    const { rerender } = render(<SignedOutElsewhere />);
    auth.isSigningOut = true;
    rerender(<SignedOutElsewhere />);
    auth.token = null;
    rerender(<SignedOutElsewhere />);
    auth.isSigningOut = false;
    rerender(<SignedOutElsewhere />);
    expect(went).toEqual([]);
  });

  it("does nothing while the token hasn't loaded, or when it's only refreshed", () => {
    auth.token = null;
    const { rerender } = render(<SignedOutElsewhere />);
    auth.token = "jwt";
    rerender(<SignedOutElsewhere />);
    auth.token = "newer";
    rerender(<SignedOutElsewhere />);
    expect(went).toEqual([]);
  });
});
