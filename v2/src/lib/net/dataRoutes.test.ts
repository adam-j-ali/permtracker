import { describe, expect, it, vi } from "vitest";

import list from "../../../scripts/data/data_routes.json";

import { isCheckedPath, isCheckedRequest, isDataRoutePath } from "./dataRoutes";

/**
 * The browser's reading of the one list of data routes (scripts/data/data_routes.json): which /api paths are the
 * site's data routes, and which of them sit behind Cloudflare's browser check, so a request to one waits for
 * Turnstile's clearance first.
 */
describe("the data routes", () => {
  it("names every route the list holds, with or without a trailing slash, and nothing beside them", () => {
    for (const route of list.routes) {
      for (const path of (route as { paths?: string[] }).paths ?? []) {
        expect(isDataRoutePath(path), path).toBe(true);
        expect(isDataRoutePath(`${path}/`), `${path}/`).toBe(true);
      }
    }
    expect(isDataRoutePath("/api/perm-entities/employer")).toBe(true);
    expect(isDataRoutePath("/api/soc/15-1252")).toBe(true);
    for (const other of ["/api/perm-casesx", "/api/health", "/api/extension/case", "/api/soc/a/b", "/v1/cases", "/perm-cases", "/api/my-receipts"]) {
      expect(isDataRoutePath(other), other).toBe(false);
    }
  });

  it("puts behind the check exactly the routes the list marks, and keeps the framed ones out", () => {
    expect(isCheckedPath("/api/perm-cases")).toBe(true);
    expect(isCheckedPath("/api/perm-cases/")).toBe(true);
    expect(isCheckedPath("/api/perm-entities/attorney")).toBe(true);
    expect(isCheckedPath("/api/reviews/older")).toBe(true);
    expect(isCheckedPath("/api/uscis-case-status")).toBe(true);
    // Frames on other sites read these, so they stay out of the check.
    for (const framed of ["/api/case-search", "/api/find-case", "/api/suggest", "/api/soc", "/api/soc/15-1252", "/api/wage-levels/areas", "/api/plan", "/api/queue-day", "/api/perm-wages"]) {
      expect(isCheckedPath(framed), framed).toBe(false);
    }
    expect(isCheckedPath("/api/health")).toBe(false);
  });

  it("agrees with the headless checks' own reading, which adds the audit key to exactly these routes", async () => {
    const checks = await import("../../../scripts/lib_audit_routes.mjs");
    const paths = list.routes.flatMap((r) => [...((r as { paths?: string[] }).paths ?? []), ...((r as { prefixes?: string[] }).prefixes ?? []).map((p) => `${p}employer`)]);
    for (const path of [...paths, ...paths.map((p) => `${p}/`), "/api/health", "/api/perm-casesx", "/perm-cases", "/api/soc/15-1252"]) {
      expect(checks.isCheckedPath(path), path).toBe(isCheckedPath(path));
    }
  });

  it("has the headless checks add the audit key to this site's checked routes alone", async () => {
    const checks = await import("../../../scripts/lib_audit_routes.mjs");
    const routes: { match: (url: URL) => boolean; handle: (route: unknown) => Promise<void> }[] = [];
    const context = { route: async (match: (url: URL) => boolean, handle: (route: unknown) => Promise<void>) => void routes.push({ match, handle }) };
    vi.stubEnv("PERMTRACKER_AUDIT_KEY", "test-key");
    expect(await checks.sendAuditKeyOnCheckedRoutes(context, "https://permtracker.app/perm-cases")).toBe(true);
    const [{ match, handle }] = routes;
    expect(match(new URL("https://permtracker.app/api/perm-cases?offset=0"))).toBe(true);
    expect(match(new URL("https://permtracker.app/api/perm-entities/employer?q=a"))).toBe(true);
    expect(match(new URL("https://permtracker.app/perm-cases"))).toBe(false);
    expect(match(new URL("https://permtracker.app/api/case-search?q=a"))).toBe(false);
    expect(match(new URL("https://challenges.cloudflare.com/api/perm-cases"))).toBe(false);
    const sent: Record<string, string>[] = [];
    await handle({ request: () => ({ headers: () => ({ accept: "application/json" }) }), continue: async (o: { headers: Record<string, string> }) => void sent.push(o.headers) });
    expect(sent).toEqual([{ accept: "application/json", "x-permtracker-audit": "test-key" }]);
    vi.unstubAllEnvs();
  });

  it("checks a request only when it goes to this site", () => {
    const origin = "https://permtracker.app";
    expect(isCheckedRequest("/api/perm-cases?offset=100", origin)).toBe(true);
    expect(isCheckedRequest("https://permtracker.app/api/pwd-cases?q=a", origin)).toBe(true);
    expect(isCheckedRequest(new URL("https://permtracker.app/api/lca-cases"), origin)).toBe(true);
    expect(isCheckedRequest("https://example.com/api/perm-cases", origin)).toBe(false);
    expect(isCheckedRequest("/api/sweep-stamp", origin)).toBe(false);
    expect(isCheckedRequest("/api/case-search?q=a", origin)).toBe(false);
    expect(isCheckedRequest("not a url at all ::", origin)).toBe(false);
  });
});
