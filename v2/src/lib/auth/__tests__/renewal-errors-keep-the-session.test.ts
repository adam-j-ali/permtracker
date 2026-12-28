/**
 * Our patch of the sign-in library (patches/@convex-dev__auth@0.0.100.patch), read from what's installed: an error while
 * a session is renewed says nothing about the session, so it must not end it. Unpatched, one failed request to Convex
 * cleared the sign-in cookies, and one failed renewal left the open app with its connection stopped. And a redirect
 * stays one on the request that renews or clears the cookies: it came back as an empty page (status 200, a Location
 * nobody follows), so a person whose sign-in had ended, or the installed app opening, met a white screen. And once a
 * password or a code was right, a refusal of the page clean-up after it no longer reads as a wrong one.
 */
import { act, renderHook } from "@testing-library/react";
import { NextRequest } from "next/server";
import { cloneElement, type ReactElement, type ReactNode } from "react";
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

async function throughTheProxy(request: NextRequest, redirectTo?: string) {
  const { convexAuthNextjsMiddleware, nextjsMiddlewareRedirect } = await import("@convex-dev/auth/nextjs/server");
  const handler = redirectTo ? async (r: NextRequest) => nextjsMiddlewareRedirect(r, redirectTo) : undefined;
  const answer = await convexAuthNextjsMiddleware(handler, { convexUrl: "https://x.convex.cloud" })(request, {} as never);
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

describe("a redirect on the request that changes the cookies", () => {
  beforeEach(() => {
    convex.fetchAction.mockReset();
    jar.cookies = new Map([["__Host-__convexAuthJWT", spent], ["__Host-__convexAuthRefreshToken", "r1"]]);
  });

  it.each([
    ["the session is over", null, "__convexAuthRefreshToken=;"],
    ["the session was renewed", { token: "t2", refreshToken: "r2" }, "__convexAuthRefreshToken=r2;"],
  ])("still goes to its page when %s, with the cookies", async (_, tokens, cookie) => {
    // Arrange
    convex.fetchAction.mockResolvedValueOnce({ tokens });
    // Act
    const answer = await throughTheProxy(new NextRequest(`${SITE}/cases/one`), "/login?next=/cases/one");
    // Assert
    expect(answer.status).toBe(307);
    expect(answer.headers.get("location")).toBe(`${SITE}/login?next=%2Fcases%2Fone`);
    expect(answer.headers.get("x-middleware-next")).toBeNull();
    expect(answer.headers.getSetCookie().join()).toContain(cookie);
  });
});

describe("a sign-in the server accepted", () => {
  it("stands when dropping the pages kept from before is refused", async () => {
    // Arrange: the clean-up's own call for the cookies fails, as it does when the front door answers for the site.
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ tokens: { token: spent, refreshToken: "dummy" } })));
    jar.cookies = new Map();
    const { ConvexAuthNextjsServerProvider } = await import("@convex-dev/auth/nextjs/server");
    // The installed library's own: other test files put a stand-in in its place, and one that lingers has no signIn.
    const { useAuthActions, useAuthToken } = await vi.importActual<typeof import("@convex-dev/auth/react")>("@convex-dev/auth/react");
    const provider = (await ConvexAuthNextjsServerProvider({ storageNamespace: "test", children: null })) as ReactElement<{ children: ReactNode }>;
    const wrapper = ({ children }: { children: ReactNode }) => cloneElement(provider, { children });
    const { result } = renderHook(() => ({ ...useAuthActions(), token: useAuthToken() }), { wrapper });

    // Act
    let answer: unknown;
    await act(async () => {
      const asked = result.current.signIn("password", { flow: "email-verification", code: "123456" });
      await vi.advanceTimersByTimeAsync(1500);
      answer = await asked;
    });

    // Assert
    expect(answer).toEqual({ signingIn: true });
    expect(result.current.token).toBe(spent);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
});
