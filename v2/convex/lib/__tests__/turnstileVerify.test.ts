import { afterEach, describe, expect, it, vi } from "vitest";

import { checkTurnstile } from "../turnstileVerify";

/**
 * A token Cloudflare refuses logs Cloudflare's own reason codes (never the token), so a refusal can be read: on Nov 30
 * 2026 every data clearance token failed Siteverify and the log said only that it failed.
 */
const TOKEN = "0.secret-token-value-that-must-never-be-logged";

function answer(body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status: 200 })) as typeof fetch;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("checkTurnstile's log", () => {
  it("names Cloudflare's reason codes when it says no, and never the token", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const got = await checkTurnstile(TOKEN, {
      action: "data-clearance",
      fetchImpl: answer({ success: false, "error-codes": ["timeout-or-duplicate"] }),
    });
    expect(got).toBe("fail");
    const said = warn.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(said).toContain("timeout-or-duplicate");
    expect(said).toContain("data-clearance");
    expect(said).not.toContain(TOKEN);
  });

  it("says when the token was made for another form", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const got = await checkTurnstile(TOKEN, { action: "data-clearance", fetchImpl: answer({ success: true, action: "signup" }) });
    expect(got).toBe("fail");
    expect(warn.mock.calls.map((c) => c.join(" ")).join("\n")).toContain("signup");
  });

  it("logs nothing on a pass", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    expect(await checkTurnstile(TOKEN, { action: "data-clearance", fetchImpl: answer({ success: true, action: "data-clearance" }) })).toBe("pass");
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("checkTurnstile across a widget switch", () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  function siteverify(accepts: string) {
    const calls: string[] = [];
    const impl = (async (_url: string, init: { body: URLSearchParams }) => {
      const secret = init.body.get("secret") ?? "";
      calls.push(secret);
      const body = secret === accepts ? { success: true, action: "signup" } : { success: false, "error-codes": ["invalid-input-secret"] };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    return { impl, calls };
  }

  it("passes a token from the next widget with the next secret, once the current one is refused as the wrong secret", async () => {
    process.env.TURNSTILE_SECRET_KEY = "current-secret";
    process.env.TURNSTILE_SECRET_KEY_NEXT = "next-secret";
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { impl, calls } = siteverify("next-secret");
    expect(await checkTurnstile(TOKEN, { action: "signup", fetchImpl: impl })).toBe("pass");
    expect(calls).toEqual(["current-secret", "next-secret"]);
  });

  it("asks once when the current secret takes the token", async () => {
    process.env.TURNSTILE_SECRET_KEY = "current-secret";
    process.env.TURNSTILE_SECRET_KEY_NEXT = "next-secret";
    const { impl, calls } = siteverify("current-secret");
    expect(await checkTurnstile(TOKEN, { action: "signup", fetchImpl: impl })).toBe("pass");
    expect(calls).toEqual(["current-secret"]);
  });

  it("never tries the next secret for a token Cloudflare refuses for itself", async () => {
    process.env.TURNSTILE_SECRET_KEY = "current-secret";
    process.env.TURNSTILE_SECRET_KEY_NEXT = "next-secret";
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const calls: string[] = [];
    const impl = (async (_url: string, init: { body: URLSearchParams }) => {
      calls.push(init.body.get("secret") ?? "");
      return new Response(JSON.stringify({ success: false, "error-codes": ["timeout-or-duplicate"] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await checkTurnstile(TOKEN, { action: "signup", fetchImpl: impl })).toBe("fail");
    expect(calls).toEqual(["current-secret"]);
  });
});
