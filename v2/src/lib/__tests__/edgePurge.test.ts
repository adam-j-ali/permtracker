import { readdirSync, readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { dropEdgeCopies } from "../edgePurge";

/** Cloudflare's copies are dropped with the page they copy, for a refresh asked from outside the server. */

const fromConvex = new Request("https://permtracker.app/api/revalidate-reviews", { headers: { "cf-ray": "x" } });
const fromServer = new Request("http://127.0.0.1:8081/api/revalidate-reviews");
const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));

beforeEach(() => {
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CF_PURGE_TOKEN", "t");
  vi.stubEnv("CF_ZONE_ID", "z");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const tagsOf = (call: number) => (JSON.parse(String(fetchMock.mock.calls[call]![1].body)) as { tags: string[] }).tags;

describe("dropEdgeCopies", () => {
  it("purges each page's own tag once, a hundred to a request", async () => {
    await dropEdgeCopies(fromConvex, ["/reviews", "/reviews", "/a b", ...Array.from({ length: 100 }, (_, i) => `/p/${i}`)]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(tagsOf(0)).toHaveLength(100);
    expect([...tagsOf(0), ...tagsOf(1)]).toEqual(["pg:/reviews", ...Array.from({ length: 100 }, (_, i) => `pg:/p/${i}`)]);
  });

  it("asks nothing for the server's own scripts, or with no token", async () => {
    await dropEdgeCopies(fromServer, ["/reviews"]);
    vi.stubEnv("CF_PURGE_TOKEN", "");
    await dropEdgeCopies(fromConvex, ["/reviews"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never fails the refresh when Cloudflare refuses or can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockRejectedValueOnce(new Error("down"));
    await expect(dropEdgeCopies(fromConvex, ["/reviews"])).resolves.toBeUndefined();
  });
});

describe("every refresh endpoint", () => {
  const routes = readdirSync("src/app/api").filter((d) => d.startsWith("revalidate-") && d !== "revalidate-api-key");
  const source = (d: string) => readFileSync(`src/app/api/${d}/route.ts`, "utf8");

  it("names the pages it expired, so whoever asked can drop Cloudflare's copies of them", () => {
    expect(routes.length).toBeGreaterThan(12);
    expect(routes.filter((d) => !/\bpaths\b[^;]*\}\)|\bpaths,\n/.test(source(d)))).toEqual([]);
  });

  it("drops them itself where Convex is the one asking", () => {
    const asked = ["convex/siteReviews.ts", "convex/firmClaims.ts", "convex/communityTimelines.ts"].flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/\$\{SITE_URL\}\/api\/(revalidate-[a-z-]+)/g)].map((m) => m[1]!),
    );
    expect(asked.sort()).toEqual(["revalidate-firm", "revalidate-reviews", "revalidate-timelines"]);
    expect(asked.filter((d) => !source(d).includes("dropEdgeCopies(request"))).toEqual([]);
  });
});
