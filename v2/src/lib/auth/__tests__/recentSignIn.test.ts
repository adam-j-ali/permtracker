import { readFileSync } from "node:fs";
import { join } from "node:path";

import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

import { REMEMBERED_MS, noteSentTokens, signedInLately } from "@/lib/auth/recentSignIn";

const session = (token: string | undefined, open: boolean) => ({ getToken: async () => token, isAuthenticated: vi.fn(async () => open) });

/** A request for a signed-in page whose browser sent this token, beside a second cookie with the same ending. */
function asking(token?: string): NextRequest {
  const request = new NextRequest("https://permtracker.app/dashboard");
  if (token) request.cookies.set("__convexAuthJWT", "other").set("__Host-__convexAuthJWT", token);
  noteSentTokens(request);
  return request;
}

describe("a signed-in page's own question, whether the session is open", () => {
  it("asks once a minute for one session, and again after it", async () => {
    const s = session("a", true);
    expect(await signedInLately(asking("a"), s, 1_000)).toBe(true);
    expect(await signedInLately(asking("a"), s, 1_000 + REMEMBERED_MS - 1)).toBe(true);
    expect(s.isAuthenticated).toHaveBeenCalledTimes(1);
    s.isAuthenticated.mockResolvedValue(false);
    expect(await signedInLately(asking("a"), s, 1_000 + REMEMBERED_MS)).toBe(false);
  });

  it("never remembers a no, and never lets one session's yes answer for another", async () => {
    const ended = session("b", false);
    expect(await signedInLately(asking("b"), ended, 0)).toBe(false);
    expect(await signedInLately(asking("b"), ended, 1)).toBe(false);
    expect(ended.isAuthenticated).toHaveBeenCalledTimes(2);
    expect(await signedInLately(asking("c"), session("c", true), 2)).toBe(true);
    expect(await signedInLately(asking("d"), session("d", false), 3)).toBe(false);
  });

  it("answers no without a token, asking nobody", async () => {
    const out = session(undefined, true);
    expect(await signedInLately(asking(), out)).toBe(false);
    expect(out.isAuthenticated).not.toHaveBeenCalled();
  });

  it("takes a session renewed on this request as open, and asks about one the browser sent", async () => {
    const renewed = session("e2", false);
    expect(await signedInLately(asking("e1"), renewed, 0)).toBe(true);
    expect(renewed.isAuthenticated).not.toHaveBeenCalled();
    // A request nobody noted, and a token that came with the browser, are asked about.
    expect(await signedInLately(new NextRequest("https://permtracker.app/dashboard"), session("f", false), 0)).toBe(false);
    expect(await signedInLately(asking("g"), session("g", false), 0)).toBe(false);
  });

  it("is used for the app's pages alone: sign-in pages and data routes ask each time", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    expect(proxy).toContain("isSignedInPath(request.nextUrl.pathname) ? signedInLately(request, convexAuth) : convexAuth.isAuthenticated()");
  });
});
