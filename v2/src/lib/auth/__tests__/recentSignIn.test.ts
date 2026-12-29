import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { REMEMBERED_MS, signedInLately } from "@/lib/auth/recentSignIn";

const session = (token: string | undefined, open: boolean) => ({ getToken: async () => token, isAuthenticated: vi.fn(async () => open) });

describe("a signed-in page's own question, whether the session is open", () => {
  it("asks once a minute for one session, and again after it", async () => {
    const s = session("a", true);
    expect(await signedInLately(s, 1_000)).toBe(true);
    expect(await signedInLately(s, 1_000 + REMEMBERED_MS - 1)).toBe(true);
    expect(s.isAuthenticated).toHaveBeenCalledTimes(1);
    s.isAuthenticated.mockResolvedValue(false);
    expect(await signedInLately(s, 1_000 + REMEMBERED_MS)).toBe(false);
  });

  it("never remembers a no, and never lets one session's yes answer for another", async () => {
    const ended = session("b", false);
    expect(await signedInLately(ended, 0)).toBe(false);
    expect(await signedInLately(ended, 1)).toBe(false);
    expect(ended.isAuthenticated).toHaveBeenCalledTimes(2);
    expect(await signedInLately(session("c", true), 2)).toBe(true);
    expect(await signedInLately(session("d", false), 3)).toBe(false);
  });

  it("answers no without a token, asking nobody", async () => {
    const out = session(undefined, true);
    expect(await signedInLately(out)).toBe(false);
    expect(out.isAuthenticated).not.toHaveBeenCalled();
  });

  it("is used for the app's pages alone: sign-in pages and data routes ask each time", () => {
    const proxy = readFileSync(join(process.cwd(), "src/proxy.ts"), "utf8");
    expect(proxy).toContain("isSignedInPath(request.nextUrl.pathname) ? signedInLately(convexAuth) : convexAuth.isAuthenticated()");
  });
});
