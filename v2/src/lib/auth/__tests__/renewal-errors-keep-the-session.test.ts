/**
 * Our patch of the sign-in library (patches/@convex-dev__auth@0.0.100.patch), read from what's installed: an error while
 * a session is renewed says nothing about the session, so it must not end it. Unpatched, one failed request to Convex
 * cleared the sign-in cookies, and one failed renewal left the open app with its connection stopped.
 */
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const convex = vi.hoisted(() => ({ fetchAction: vi.fn() }));
const jar = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("convex/nextjs", () => convex);
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "permtracker.app" }),
  cookies: async () => ({ get: (name: string) => (jar.cookies.has(name) ? { name, value: jar.cookies.get(name) } : undefined) }),
}));

const SITE = "https://permtracker.app";
/** A token that ended an hour ago, so every request has to renew it. */
const spent = `${btoa("{}")}.${btoa(JSON.stringify({ sub: "u|s", iat: Date.now() / 1000 - 7200, exp: Date.now() / 1000 - 3600 }))}.x`;

async function throughTheProxy(request: NextRequest) {
  const { convexAuthNextjsMiddleware } = await import("@convex-dev/auth/nextjs/server");
  const answer = await convexAuthNextjsMiddleware(undefined, { convexUrl: "https://x.convex.cloud" })(request, {} as never);
  return answer as Response;
}

describe("an error while a session is renewed", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    convex.fetchAction.mockReset();
    jar.cookies = new Map([["__Host-__convexAuthJWT", spent], ["__Host-__convexAuthRefreshToken", "r1"]]);
  });

  it("keeps the cookies on a page load, and a session that's truly over still loses them", async () => {
    convex.fetchAction.mockRejectedValueOnce(new Error("fetch failed"));
    const failed = await throughTheProxy(new NextRequest(`${SITE}/dashboard`));
    expect(convex.fetchAction).toHaveBeenCalledTimes(1);
    expect(failed.headers.getSetCookie()).toEqual([]);

    convex.fetchAction.mockResolvedValueOnce({ tokens: null });
    const over = await throughTheProxy(new NextRequest(`${SITE}/dashboard`));
    expect(over.headers.getSetCookie().join()).toContain("__convexAuthRefreshToken=;");
  });

  it("keeps the cookies when the open app asks, and a session that's truly over still loses them", async () => {
    const ask = () =>
      new NextRequest(`${SITE}/api/auth`, { method: "POST", body: JSON.stringify({ action: "auth:signIn", args: { refreshToken: "dummy" } }) });
    convex.fetchAction.mockRejectedValueOnce(new Error("fetch failed"));
    const failed = await throughTheProxy(ask());
    expect(failed.status).toBe(400);
    expect(failed.headers.getSetCookie()).toEqual([]);

    convex.fetchAction.mockResolvedValueOnce({ tokens: null });
    const over = await throughTheProxy(ask());
    expect(await over.json()).toEqual({ tokens: null });
    expect(over.headers.getSetCookie().join()).toContain("__convexAuthRefreshToken=;");
  });
});
