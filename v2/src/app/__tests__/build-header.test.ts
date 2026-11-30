import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Every data answer names the build that made it (`x-pt-build`), so a page from an older build reloads into the live
 * one before its old script reads an answer whose shape changed (src/lib/net/dataFetch.ts; Nov 30 2026: a tab from
 * the Nov 18 build crashed on the decided feed's new pages). The real config is loaded, as in embed-headers.test.ts.
 */

vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));

type Rule = { source: string; headers: { key: string; value: string }[] };

async function headersFor(path: string): Promise<Map<string, string>> {
  vi.resetModules();
  const config = (await import("../../../next.config")).default as { headers: () => Promise<Rule[]> };
  const out = new Map<string, string>();
  for (const rule of await config.headers()) {
    const re = pathToRegexp(rule.source, [], { strict: true, sensitive: false, delimiter: "/" });
    if (re.test(path)) for (const h of rule.headers) out.set(h.key.toLowerCase(), h.value);
  }
  return out;
}

afterEach(() => vi.unstubAllEnvs());

describe("the build on every data answer", () => {
  it("names the build on the API's answers and leaves the pages alone", async () => {
    vi.stubEnv("DEPLOYMENT_ID", "da52ee140c31-408");
    expect((await headersFor("/api/decided-cases")).get("x-pt-build")).toBe("da52ee140c31-408");
    expect((await headersFor("/api/case-search")).get("x-pt-build")).toBe("da52ee140c31-408");
    expect((await headersFor("/perm-decision-activity")).get("x-pt-build")).toBeUndefined();
  });

  it("names none where no build is set (the dev server), so no page ever reloads there", async () => {
    vi.stubEnv("DEPLOYMENT_ID", "");
    expect((await headersFor("/api/decided-cases")).get("x-pt-build")).toBeUndefined();
  });
});
