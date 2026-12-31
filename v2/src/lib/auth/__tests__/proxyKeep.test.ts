/** The proxy writes the session's cookies to last only for a browser that asked to be kept in (keepSignedIn.ts). */
import { NextRequest } from "next/server";
import type { NextFetchEvent } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";

const made = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
  return { used: [] as (number | null)[], cookies: [] as string[] };
});
vi.mock("@convex-dev/auth/nextjs/server", async (original) => ({
  ...(await original<object>()),
  convexAuthNextjsMiddleware: (_: unknown, { cookieConfig }: { cookieConfig: { maxAge: number | null } }) => async () => {
    made.used.push(cookieConfig.maxAge);
    const answer = new Response(null);
    for (const cookie of made.cookies) answer.headers.append("Set-Cookie", cookie);
    return answer;
  },
}));

beforeEach(() => {
  made.used = [];
  made.cookies = [];
});

it("lasts 30 days with the mark, and ends with the browser without it", async () => {
  const { proxy } = await import("@/proxy");
  const visit = (mark?: string) => {
    const request = new NextRequest("https://permtracker.app/dashboard");
    if (mark) request.cookies.set("pt-keep", mark);
    return proxy(request, {} as NextFetchEvent);
  };
  await visit();
  await visit("1");
  await visit("no");
  expect(made.used).toEqual([null, 30 * 86_400, null]);
});

it("sends the mark again with a renewed session, and never with a sign-out", async () => {
  const { proxy } = await import("@/proxy");
  const marked = async (mark: string | undefined, ...cookies: string[]) => {
    made.cookies = cookies;
    const request = new NextRequest("https://permtracker.app/dashboard");
    if (mark) request.cookies.set("pt-keep", mark);
    const answer = await proxy(request, {} as NextFetchEvent);
    return answer?.headers.getSetCookie().filter((line) => line.startsWith("pt-keep="));
  };
  const renewed = "__Host-__convexAuthJWT=h.p.s; Path=/";
  expect(await marked("1", renewed)).toEqual([`pt-keep=1; Path=/; SameSite=Lax; Max-Age=${30 * 86_400}; Secure`]);
  expect(await marked("1", "__Host-__convexAuthJWT=; Path=/; Max-Age=0")).toEqual([]);
  expect(await marked("1")).toEqual([]);
  expect(await marked(undefined, renewed)).toEqual([]);
});
