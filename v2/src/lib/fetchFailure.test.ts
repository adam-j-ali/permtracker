import { describe, expect, it } from "vitest";

import { CHECK_DIDNT_FINISH, failureFromResponse } from "./fetchFailure";

/** The words a list shows when a request fails: the server's own reason when it gave one, and never silence. */
describe("failureFromResponse", () => {
  it("says the person check didn't finish when Cloudflare answered with its challenge", async () => {
    const res = new Response("<!doctype html><title>Just a moment...</title>", {
      status: 403,
      headers: { "cf-mitigated": "challenge", "content-type": "text/html" },
    });
    const failure = await failureFromResponse(res);
    expect(failure.message).toBe(CHECK_DIDNT_FINISH);
    expect(failure.status).toBe(403);
  });

  it("keeps the front door's own sentence for a 429, and the plain error line for any other refusal", async () => {
    const limited = new Response(JSON.stringify({ error: "rate_limited", message: "Too many requests from this address. Try again in a few seconds." }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "30" },
    });
    expect((await failureFromResponse(limited)).message).toBe("Too many requests from this address. Try again in a few seconds.");
    const refused = new Response("forbidden", { status: 403 });
    expect((await failureFromResponse(refused)).message).toMatch(/HTTP 403/);
  });
});
