/** Where the window's Google sign-in ends: the proxy's word for how it ended, and the page that passes it on. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { fetchQuery, session } = vi.hoisted(() => ({ fetchQuery: vi.fn(), session: { token: "" } }));
vi.mock("convex/nextjs", () => ({ fetchQuery, fetchMutation: vi.fn() }));
vi.mock("@/lib/sentry", () => ({ addBreadcrumb: vi.fn() }));
// Convex Auth's middleware for a code: the same address without it, the session set or cleared.
vi.mock("@convex-dev/auth/nextjs/server", () => ({
  convexAuthNextjsMiddleware: () => async (request: NextRequest) => {
    if (!request.nextUrl.searchParams.get("code")) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.searchParams.delete("code");
    const res = NextResponse.redirect(url);
    res.cookies.set("__Host-__convexAuthJWT", session.token, { path: "/", secure: true, httpOnly: true, sameSite: "lax" });
    return res;
  },
  createRouteMatcher: () => () => false,
  nextjsMiddlewareRedirect: vi.fn(),
}));

import { proxy } from "@/proxy";
import { GET } from "../route";

const SITE = "https://permtracker.app";
async function back(path: string) {
  const request = new NextRequest(`${SITE}${path}`);
  request.cookies.set("__Host-__convexAuthOAuthVerifier", "v1");
  return (await proxy(request, {} as never))!;
}

beforeEach(() => {
  fetchQuery.mockReset().mockResolvedValue(false);
  session.token = "a.b.c";
});

describe("the proxy, for a code that came back to the window", () => {
  it("says done, and leaves the session's cookie as the library set it", async () => {
    const res = await back("/api/google/window?code=12345678");
    expect(res.headers.get("location")).toBe(`${SITE}/api/google/window?ended=done`);
    expect(res.headers.get("set-cookie")).toMatch(/^__Host-__convexAuthJWT=a\.b\.c;.*Secure; HttpOnly; SameSite=lax/);
  });

  it("says a locked account is locked, and any other refusal unfinished, with the cookies cleared", async () => {
    session.token = "";
    fetchQuery.mockResolvedValue(true);
    const locked = await back("/api/google/window?code=12345678");
    expect(locked.headers.get("location")).toBe(`${SITE}/api/google/window?ended=locked`);
    expect(locked.headers.get("set-cookie")).toContain("__Host-__convexAuthJWT=;");
    fetchQuery.mockResolvedValue(false);
    expect((await back("/api/google/window?code=12345678")).headers.get("location")).toBe(`${SITE}/api/google/window?ended=unfinished`);
  });

  it("leaves the redirect's own return alone", async () => {
    expect((await back("/dashboard?code=12345678")).headers.get("location")).toBe(`${SITE}/dashboard`);
    session.token = "";
    fetchQuery.mockResolvedValue(true);
    expect((await back("/dashboard?code=12345678")).headers.get("location")).toBe(`${SITE}/login?locked=1`);
  });
});

describe("the window's page", () => {
  /** Its script, run with a stand-in channel. */
  async function run(query: string) {
    const html = await GET(new Request(`${SITE}/api/google/window${query}`)).text();
    const script = /<script>([\s\S]*)<\/script>/.exec(html)![1]!;
    const sent: unknown[] = [];
    const close = vi.fn();
    const channel: { onmessage?: (e: unknown) => void; postMessage: (d: unknown) => void } = { postMessage: (d) => sent.push(d) };
    const win = { BroadcastChannel: true, close };
    new Function("window", "location", "BroadcastChannel", script)(win, { origin: SITE }, function () {
      return channel;
    });
    return { html, sent, close, hear: (origin: string, data: unknown) => channel.onmessage!({ origin, data }) };
  }

  it("says how it ended and nothing else, and closes only when this site has heard", async () => {
    const { sent, close, hear } = await run("?ended=done");
    expect(sent).toEqual([{ kind: "ended", outcome: "done" }]);
    hear("https://elsewhere.example", { kind: "heard" });
    hear(SITE, { kind: "ended", outcome: "done" });
    expect(close).not.toHaveBeenCalled();
    hear(SITE, { kind: "heard" });
    expect(close).toHaveBeenCalledOnce();
  });

  it("reads a cancelled sign-in, which comes back with nothing, and never prints the address", async () => {
    expect((await run("")).sent).toEqual([{ kind: "ended", outcome: "unfinished" }]);
    const odd = await run("?ended=%3C/script%3E&code=12345678");
    expect(odd.sent).toEqual([{ kind: "ended", outcome: "unfinished" }]);
    expect(odd.html).not.toContain("12345678");
    expect(odd.html.match(/<\/script>/g)).toHaveLength(1);
  });
});
