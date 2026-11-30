/**
 * The data routes' Turnstile clearance is verified with Cloudflare's Siteverify, as Cloudflare requires of every
 * token: the browser posts the token it got (src/components/security/ClearanceWidget.tsx) and this route asks
 * Cloudflare through the same check the contact form uses (convex/lib/turnstileVerify.ts), for this widget's action.
 *
 * @module
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { DATA_CLEARANCE_ACTION } from "../lib/turnstileVerify";

const post = (t: ReturnType<typeof createTestContext>, body: string, headers: Record<string, string> = {}) =>
  t.fetch("/turnstile/clearance", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });

let siteverify: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("TURNSTILE_SECRET_KEY", "secret");
  siteverify = vi.fn(async () => new Response(JSON.stringify({ success: true, action: DATA_CLEARANCE_ACTION }), { status: 200 }));
  vi.stubGlobal("fetch", siteverify);
});
afterEach(async () => {
  await settleScheduled();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /turnstile/clearance", () => {
  it("asks Siteverify about the token, for this widget's action, and says it passed", async () => {
    const t = createTestContext();
    const res = await post(t, JSON.stringify({ token: "XXXX.DUMMY.TOKEN.XXXX" }), { "X-PT-Client-IP": "203.0.113.9" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, result: "pass" });
    expect(siteverify).toHaveBeenCalledTimes(1);
    const [url, init] = siteverify.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(String(init.body)).toContain("response=XXXX.DUMMY.TOKEN.XXXX");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses a token made for another form", async () => {
    siteverify.mockResolvedValueOnce(new Response(JSON.stringify({ success: true, action: "signup" }), { status: 200 }));
    const t = createTestContext();
    const res = await post(t, JSON.stringify({ token: "tok" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, result: "fail" });
  });

  it("answers a missing token, a malformed body and an oversized one before calling Cloudflare", async () => {
    const t = createTestContext();
    expect((await post(t, JSON.stringify({}))).status).toBe(400);
    expect((await post(t, "not json")).status).toBe(400);
    expect((await post(t, JSON.stringify({ token: "x".repeat(5000) }))).status).toBe(413);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("calls Cloudflare's outage an outage, not a failed person", async () => {
    siteverify.mockResolvedValueOnce(new Response("{}", { status: 502 }));
    const t = createTestContext();
    const res = await post(t, JSON.stringify({ token: "tok" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, result: "unreachable" });
  });
});
