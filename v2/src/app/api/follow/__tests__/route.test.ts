/**
 * What /api/follow sends on: the account's own address and nothing the body says about it, with the visitor's address
 * as nginx set it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const account = vi.hoisted(() => ({ token: "session" as string | undefined, email: "me@example.com" as string | null }));

vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: async () => account.token }));
vi.mock("convex/nextjs", () => ({ fetchQuery: async () => account.email }));

import { NextRequest } from "next/server";

import { POST } from "../route";

const sent = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));

beforeEach(() => {
  account.token = "session";
  account.email = "me@example.com";
  sent.mockClear();
  vi.stubGlobal("fetch", sent);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://example.convex.site");
});

const post = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  POST(
    new NextRequest("http://localhost/api/follow", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ path: "/digest/subscribe", body }),
    }),
  );
const forwarded = () => sent.mock.calls[0]![1]!;

describe("sending a follow on with the session", () => {
  it("fills in the account's own address, and forwards only nginx's visitor address", async () => {
    await post({ source: "x" }, { "x-real-ip": "203.0.113.7", "x-pt-client-ip": "198.51.100.1" });
    expect(JSON.parse(String(forwarded().body))).toEqual({ source: "x", email: "me@example.com" });
    expect(forwarded().headers).toMatchObject({ "x-pt-client-ip": "203.0.113.7", Authorization: "Bearer session" });
  });

  it("refuses a body that names somebody else's address", async () => {
    const res = await post({ email: "someone@example.com" });
    expect(res.status).toBe(403);
    expect(sent).not.toHaveBeenCalled();
  });

  it("refuses an account with no proved address, and a signed-out caller", async () => {
    account.email = null;
    expect((await post({})).status).toBe(403);
    account.token = undefined;
    expect((await post({})).status).toBe(401);
    expect(sent).not.toHaveBeenCalled();
  });
});
