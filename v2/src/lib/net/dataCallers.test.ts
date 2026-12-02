import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import list from "../../../scripts/data/data_routes.json";

/**
 * Every data request the site's pages make goes through `dataFetch` (src/lib/net/dataFetch.ts), so a route behind
 * Cloudflare's browser check gets Turnstile's clearance first, and a challenged request is sent once more after the
 * person passes. A bare `fetch` to a data route would skip both and fail for everyone once the rule is on.
 *
 * So: a source file that names a data route (any in scripts/data/data_routes.json) never calls a bare `fetch`, and the
 * shared readers that take a route from their caller (the list pager, the entity search, the public query hook, the
 * search palette) ask through `dataFetch`. The routes' own handlers and the server's database reads are left out:
 * they answer the requests, they don't make them.
 */
const ROOT = process.cwd();
const SRC = join(ROOT, "src");
const SERVER_SIDE = [join(SRC, "app", "api"), join(SRC, "lib", "db")];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (SERVER_SIDE.includes(path) || name === "__tests__" || name === "node_modules") continue;
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|stories|ssr\.test)\.tsx?$/.test(name) && !name.endsWith(".d.ts")) out.push(path);
  }
  return out;
}

/** The source without comments, so a route named in a comment isn't read as a call. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

const BASES = (list.routes as { nginx: string }[]).map((r) => `/api/${/^[a-z0-9/-]+?(?=\(|\[|$)/.exec(r.nginx)![0].replace(/\/$/, "")}`);
const NAMES_A_ROUTE = new RegExp(`(${BASES.map((b) => b.replace(/[-/]/g, "\\$&")).join("|")})(?![a-z0-9-])`);
const BARE_FETCH = /(?<![.\w])fetch\(/;

describe("data requests go through dataFetch", () => {
  const files = walk(SRC);

  it("reads a real list of routes and a real source tree", () => {
    expect(BASES.length).toBeGreaterThan(25);
    expect(files.length).toBeGreaterThan(500);
    // The gate's own shape: a file that names a route and calls fetch is caught.
    expect(NAMES_A_ROUTE.test('fetch(`/api/perm-cases?offset=0`)') && BARE_FETCH.test('fetch(`/api/perm-cases`)')).toBe(true);
    expect(NAMES_A_ROUTE.test("/api/perm-casesx")).toBe(false);
    expect(BARE_FETCH.test("dataFetch(url)")).toBe(false);
  });

  it("no file that names a data route calls a bare fetch", () => {
    const offenders = files
      .map((path) => ({ path, src: code(path) }))
      .filter(({ src }) => NAMES_A_ROUTE.test(src) && BARE_FETCH.test(src))
      .map(({ path }) => relative(ROOT, path));
    expect(offenders).toEqual([]);
  });

  it("the shared readers that take a route from their caller ask through dataFetch", () => {
    // The palette's and the homepage box's name lookup (src/lib/search/nameLookup.ts) asks for both since Dec 2 2026.
    for (const path of ["src/lib/lists/fetchListSlice.ts", "src/lib/fetchEntities.ts", "src/hooks/usePublicQuery.ts", "src/lib/search/nameLookup.ts"]) {
      const src = code(join(ROOT, path));
      expect(src, path).toContain("dataFetch(");
      expect(BARE_FETCH.test(src), path).toBe(false);
    }
  });
});
