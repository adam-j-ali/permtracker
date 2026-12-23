/** A Google sign-in refused for a lock lands on the sign-in page with the reason; every other answer passes untouched. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const { fetchQuery } = vi.hoisted(() => ({ fetchQuery: vi.fn() }));
vi.mock("convex/nextjs", () => ({ fetchQuery }));
import { lockedGoogleAnswer } from "../lockedGoogle";

const SITE = "https://permtracker.app";
const request = (path = "/dashboard?code=12345678") => {
  const req = new NextRequest(`${SITE}${path}`);
  req.cookies.set("__Host-__convexAuthOAuthVerifier", "v1");
  return req;
};
/** Convex Auth's answer: on to the page, with the token set, or cleared when the exchange failed. */
function answer(token: string) {
  const res = NextResponse.redirect(`${SITE}/dashboard`);
  res.cookies.set("__Host-__convexAuthJWT", token, { path: "/", secure: true, httpOnly: true });
  return res;
}

beforeEach(() => {
  fetchQuery.mockReset().mockResolvedValue(true);
});

describe("a Google sign-in that came back", () => {
  it("goes to the sign-in page's words when the account is locked, with the cookies still cleared", async () => {
    const res = await lockedGoogleAnswer(request(), answer(""));
    expect(fetchQuery.mock.calls[0]![1]).toEqual({ code: "12345678", verifier: "v1" });
    expect(res?.headers.get("location")).toBe(`${SITE}/login?locked=1`);
    expect(res?.headers.get("set-cookie")).toContain("__Host-__convexAuthJWT=;");
  });

  it("is left alone when it worked, asking nothing", async () => {
    expect(await lockedGoogleAnswer(request(), answer("a.b.c"))).toBeNull();
    expect(await lockedGoogleAnswer(request("/uscis-account-reader?code=FTA1"), NextResponse.next())).toBeNull();
    expect(fetchQuery).not.toHaveBeenCalled();
  });

  it("is left alone when it failed another way, or nobody can say why", async () => {
    fetchQuery.mockResolvedValue(false);
    expect(await lockedGoogleAnswer(request(), answer(""))).toBeNull();
    fetchQuery.mockRejectedValue(new Error("down"));
    expect(await lockedGoogleAnswer(request(), answer(""))).toBeNull();
  });
});
