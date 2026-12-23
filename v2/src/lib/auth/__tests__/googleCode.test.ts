import { readFileSync } from "node:fs";

import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { options } = vi.hoisted(() => ({ options: { shouldHandleCode: null as null | ((r: NextRequest) => boolean) } }));

vi.mock("convex/nextjs", () => ({ fetchMutation: vi.fn() }));
vi.mock("@convex-dev/auth/nextjs/server", () => ({
  convexAuthNextjsMiddleware: (_handler: unknown, given: { shouldHandleCode: (r: NextRequest) => boolean }) => {
    options.shouldHandleCode = given.shouldHandleCode;
    return vi.fn();
  },
  createRouteMatcher: () => () => false,
  nextjsMiddlewareRedirect: vi.fn(),
}));
vi.mock("@/lib/sentry", () => ({ addBreadcrumb: vi.fn() }));

import "@/proxy";

const handled = (path: string) => options.shouldHandleCode!(new NextRequest(`https://permtracker.app${path}`));

describe("which ?code= is a sign-in", () => {
  it("takes Google's return, on whichever page it lands", () => {
    expect(handled("/dashboard?code=01234567")).toBe(true);
    expect(handled("/perm-case-status?case=x&code=98765432")).toBe(true);
  });

  it("leaves a page's own code alone, so its reader stays signed in", () => {
    expect(handled("/uscis-account-reader?code=FTA1")).toBe(false);
    expect(handled("/uscis-account-reader?code=")).toBe(false);
    expect(handled("/anything?code=0123456789")).toBe(false);
  });

  it("leaves the Calendar connection's code to its own route", () => {
    expect(handled("/api/google/callback?code=01234567")).toBe(false);
  });

  it("matches the code the library makes", () => {
    const made = readFileSync("node_modules/@convex-dev/auth/dist/server/implementation/mutations/userOAuth.js", "utf8");
    expect(made).toContain('generateRandomString(8, "0123456789")');
  });
});
