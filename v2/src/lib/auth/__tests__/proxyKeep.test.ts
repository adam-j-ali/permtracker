/** The proxy writes the session's cookies to last only for a browser that asked to be kept in (keepSignedIn.ts). */
import { NextRequest } from "next/server";
import type { NextFetchEvent } from "next/server";
import { expect, it, vi } from "vitest";

const made = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_KEEP_SIGNED_IN = "on";
  return { used: [] as (number | null)[] };
});
vi.mock("@convex-dev/auth/nextjs/server", async (original) => ({
  ...(await original<object>()),
  convexAuthNextjsMiddleware: (_: unknown, { cookieConfig }: { cookieConfig: { maxAge: number | null } }) => async () => {
    made.used.push(cookieConfig.maxAge);
    return new Response(null);
  },
}));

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
