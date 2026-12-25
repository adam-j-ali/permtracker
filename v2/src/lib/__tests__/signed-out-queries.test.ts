/**
 * A page's live queries run once more as somebody signs out, before the page leaves. A query that throws then breaks
 * its part of the page on the way out, so every query a component keeps open answers "nothing" to a signed-out caller
 * (getCurrentUserIdOrNull). Queries an action or a one-off call makes may still throw.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const at = join(dir, n);
    if (statSync(at).isDirectory()) return n === "__tests__" || n === "node_modules" ? [] : files(at);
    return /\.tsx?$/.test(n) && !/\.(test|stories)\.tsx?$/.test(n) ? [at] : [];
  });

/** Every `api.module.query` a component holds open with useQuery or usePaginatedQuery. */
function mounted(source: string): string[] {
  return [...source.matchAll(/use(?:Paginated)?Query\(\s*api\.(\w+)\.(\w+)/g)].map((m) => `${m[1]}.${m[2]}`);
}

/** The queries in a Convex module that throw when nobody is signed in. */
function throwing(name: string, source: string): string[] {
  return [...source.matchAll(/export const (\w+) = query\(\{/g)].flatMap((m) => {
    const end = source.indexOf("\nexport ", m.index + 1);
    const body = source.slice(m.index, end < 0 ? undefined : end);
    return /await getCurrentUserId\(ctx\)/.test(body) ? [`${name}.${m[1]}`] : [];
  });
}

describe("signing out", () => {
  it("sees a throwing query when there is one", () => {
    expect(throwing("x", 'export const a = query({\n handler: async (ctx) => { await getCurrentUserId(ctx); } });\nexport const b = query({});')).toEqual(["x.a"]);
    expect(mounted("const q = useQuery(\n  api.x.a, {});")).toEqual(["x.a"]);
  });

  it("no query a component keeps open throws for a signed-out caller", () => {
    const root = process.cwd();
    const open = new Set(files(join(root, "src")).flatMap((f) => mounted(readFileSync(f, "utf8"))));
    expect(open.size).toBeGreaterThan(50);
    const bad = readdirSync(join(root, "convex"))
      .filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"))
      .flatMap((n) => throwing(n.slice(0, -3), readFileSync(join(root, "convex", n), "utf8")))
      .filter((q) => open.has(q));
    expect(bad).toEqual([]);
  });
});
