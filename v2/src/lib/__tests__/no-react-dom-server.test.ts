import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Next refuses `react-dom/server` in an App Router module graph at build time, and `pnpm check` never runs a
 * production build: on Dec 1 2026 one share card's import failed every site build for six hours while every gate
 * passed. Site code writes markup with `svgMarkup` (src/lib/svgMarkup.ts); only tests may import the server renderer.
 */
const ROOT = join(process.cwd(), "src");

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== "__tests__" && name !== "node_modules") sources(p, out);
    } else if (/\.(ts|tsx|js|mjs)$/.test(name) && !/\.(test|spec|stories)\.\w+$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

describe("site code and react-dom/server", () => {
  it("no file the site builds imports the server renderer", () => {
    const offenders = sources(ROOT).filter((f) => /from\s+["']react-dom\/server(?:\.\w+)?["']|require\(\s*["']react-dom\/server/.test(readFileSync(f, "utf8")));
    expect(offenders.map((f) => relative(ROOT, f))).toEqual([]);
  });

  it("would catch one (the probe)", () => {
    expect(/from\s+["']react-dom\/server(?:\.\w+)?["']/.test('import { renderToStaticMarkup } from "react-dom/server";')).toBe(true);
    expect(/from\s+["']react-dom\/server(?:\.\w+)?["']/.test('import x from "react-dom/server.edge";')).toBe(true);
  });
});
