import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { registerClearanceHost, resetClearanceForTests, type ClearanceRun } from "./clearance";
import { BUILD_RELOAD_KEY, dataFetch, isChallenge, setReloadForTests } from "./dataFetch";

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
    const res = await dataFetch("/api/find-case?employer=acme");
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
    await expect(dataFetch("/api/find-case?employer=a", { timeoutMs: 20 })).rejects.toMatchObject({ name: "TimeoutError" });
    const controller = new AbortController();
    const asked = dataFetch("/api/find-case?employer=b", { timeoutMs: 5_000, signal: controller.signal });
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

// Nov 30 2026: a tab open since the Nov 18 build asked the decided feed after its answer changed shape, and its old
// script read `.length` of a list the new answer no longer carries. Every data answer now names the build that made
// it (`x-pt-build`); a page from another build reloads into the live one, once, before its script reads the answer.
describe("dataFetch and the live build", () => {
  const stamped = (build: string) =>
    new Response(JSON.stringify({ rows: [] }), { status: 200, headers: { "content-type": "application/json", "x-pt-build": build } });

  afterEach(() => {
    vi.unstubAllEnvs();
    setReloadForTests(null);
    try {
      sessionStorage.removeItem(BUILD_RELOAD_KEY);
    } catch {
      /* no storage */
    }
  });

  it("hands back an answer from the page's own build, or one with no stamp, as it came", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "abc-1");
    const reload = vi.fn();
    setReloadForTests(reload);
    vi.stubGlobal("fetch", vi.fn(async () => stamped("abc-1")));
    expect((await dataFetch("/api/find-case?employer=acme")).status).toBe(200);
    vi.stubGlobal("fetch", vi.fn(async () => ok()));
    expect((await dataFetch("/api/find-case?employer=acme")).status).toBe(200);
    expect(reload).not.toHaveBeenCalled();
  });

  it("reloads a page from an older build into the live one, and never hands its old script the new answer", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "old-1");
    const reload = vi.fn();
    setReloadForTests(reload);
    vi.stubGlobal("fetch", vi.fn(async () => stamped("new-2")));
    const settled = await Promise.race([
      dataFetch("/api/decided-cases?from=2026-11-01").then(() => "answered"),
      new Promise((r) => setTimeout(() => r("held"), 50)),
    ]);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(settled).toBe("held");
  });

  it("reloads once per live build: still behind after that, it hands the answer back rather than loop", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "old-1");
    const reload = vi.fn();
    setReloadForTests(reload);
    sessionStorage.setItem(BUILD_RELOAD_KEY, "new-2");
    vi.stubGlobal("fetch", vi.fn(async () => stamped("new-2")));
    expect((await dataFetch("/api/decided-cases?from=2026-11-01")).status).toBe(200);
    expect(reload).not.toHaveBeenCalled();
  });

  it("never reloads a page that knows no build of its own (the dev server)", async () => {
    vi.stubEnv("NEXT_DEPLOYMENT_ID", "");
    const reload = vi.fn();
    setReloadForTests(reload);
    vi.stubGlobal("fetch", vi.fn(async () => stamped("new-2")));
    expect((await dataFetch("/api/decided-cases?from=2026-11-01")).status).toBe(200);
    expect(reload).not.toHaveBeenCalled();
  });
});
