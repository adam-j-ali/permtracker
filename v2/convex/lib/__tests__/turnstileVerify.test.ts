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
