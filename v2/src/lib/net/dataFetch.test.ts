import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerClearanceHost, resetClearanceForTests, type ClearanceRun } from "./clearance";
import { dataFetch, isChallenge } from "./dataFetch";

/**
 * Every data request the site's pages make goes through `dataFetch`. A request to a route behind Cloudflare's
 * browser check gets clearance first, and one Cloudflare answers with its challenge is sent once more after the
 * person passes. Everything else is a plain fetch.
 */

const ok = () => new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { "content-type": "application/json" } });
const challenge = () => new Response("<html>Just a moment</html>", { status: 403, headers: { "cf-mitigated": "challenge" } });

function hostAnswering(result: ClearanceRun) {
  const run = vi.fn(async () => result);
  return { run, off: registerClearanceHost({ run }) };
}

let off: (() => void) | null = null;

beforeEach(() => resetClearanceForTests());
afterEach(() => {
  off?.();
  off = null;
  resetClearanceForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("dataFetch", () => {
  it("is a plain fetch for a route outside the check, and never runs it", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const host = hostAnswering("cleared");
    off = host.off;
    const res = await dataFetch("/api/case-search?q=acme");
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(host.run).not.toHaveBeenCalled();
  });

  it("never clears for another site's address", async () => {
    const fetchMock = vi.fn(async () => ok());
    vi.stubGlobal("fetch", fetchMock);
    const host = hostAnswering("cleared");
    off = host.off;
    await dataFetch("https://example.com/api/perm-cases");
    expect(host.run).not.toHaveBeenCalled();
  });

  it("gets clearance out of sight before a checked request", async () => {
    const order: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async () => (order.push("fetch"), ok())));
    off = registerClearanceHost({ run: async (mode) => (order.push(mode), "cleared") });
    await dataFetch("/api/perm-cases?offset=0&limit=50");
    expect(order).toEqual(["background", "fetch"]);
  });

  it("sends a challenged request once more after the person passes the check", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(challenge()).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    const run = vi.fn(async (mode: "background" | "person") => (mode === "person" ? "cleared" : "needs-person") as ClearanceRun);
    off = registerClearanceHost({ run });
    const res = await dataFetch("/api/pwd-cases?sort=filed");
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(run.mock.calls.map((c) => c[0])).toEqual(["background", "person"]);
  });

  it("hands back the challenge, unsent again, when the person closes the panel", async () => {
    const fetchMock = vi.fn(async () => challenge());
    vi.stubGlobal("fetch", fetchMock);
    off = registerClearanceHost({ run: async (mode) => (mode === "person" ? "dismissed" : "needs-person") });
    const res = await dataFetch("/api/lca-cases");
    expect(isChallenge(res)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("sends a request once more at most, whatever the second answer is", async () => {
    const fetchMock = vi.fn(async () => challenge());
    vi.stubGlobal("fetch", fetchMock);
    off = registerClearanceHost({ run: async () => "cleared" });
    const res = await dataFetch("/api/perm-entities/employer?q=a");
    expect(isChallenge(res)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("still tries the request when nothing can run the check", async () => {
    const fetchMock = vi.fn(async () => challenge());
    vi.stubGlobal("fetch", fetchMock);
    const res = await dataFetch("/api/perm-cases");
    expect(isChallenge(res)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("stops a request that hangs past its deadline with a TimeoutError, and a called-off one with an AbortError", async () => {
    const hanging = (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    vi.stubGlobal("fetch", vi.fn(hanging));
    await expect(dataFetch("/api/case-search?q=a", { timeoutMs: 20 })).rejects.toMatchObject({ name: "TimeoutError" });
    const controller = new AbortController();
    const asked = dataFetch("/api/case-search?q=b", { timeoutMs: 5_000, signal: controller.signal });
    controller.abort();
    await expect(asked).rejects.toMatchObject({ name: "AbortError" });
  });

  it("doesn't count the person's time on the check against the request's deadline", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValueOnce(challenge()).mockResolvedValueOnce(ok());
    vi.stubGlobal("fetch", fetchMock);
    let pass: (r: ClearanceRun) => void = () => {};
    off = registerClearanceHost({
      run: (mode) => (mode === "person" ? new Promise<ClearanceRun>((r) => (pass = r)) : Promise.resolve("needs-person")),
    });
    const asked = dataFetch("/api/perm-cases", { timeoutMs: 1_000 });
    await vi.advanceTimersByTimeAsync(30_000);
    pass("cleared");
    const res = await asked;
    expect(res.status).toBe(200);
  });
});
