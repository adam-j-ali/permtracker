import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * A page drawn on the server may use a component from a "use client" file, never a plain function or constant.
 *
 * Next hands the server a reference in place of each export of such a file. A component's reference is drawn in the
 * browser; a function's throws "Attempted to call spansYears() from the server but it's on the client", and a constant's
 * holds nothing. The typecheck, the unit tests (which import the real file) and the build all pass, and the page is a
 * 500 for its first visitor (Dec 30 2026, caught before it shipped). The function belongs in a file of its own.
 */

const SRC = join(process.cwd(), "src");
const CLIENT = /^["']use client["']/m;
const SERVER_ROOT = /^app\/.*(?:page|layout|template|loading|not-found|default|route|opengraph-image|sitemap|robots|manifest)\.tsx?$|^proxy\.ts$/;
/** `import a, { b as c } from "x"` and `export { b } from "x"`; a whole-statement type import carries nothing. */
const FROM = /^(?:import|export) (?!type )([^;"']*?) from ["']([^"']+)["']/gm;
/** A component starts with a capital and has a small letter after it; ALL_CAPS is a constant, `useThis` a hook. */
const COMPONENT = /^[A-Z][A-Za-z0-9]*[a-z][A-Za-z0-9]*$/;

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter(
  (f) => /\.tsx?$/.test(f) && !/(?:^|\/)__tests__\/|\.test\.tsx?$|\.stories\.tsx$|\.d\.ts$/.test(f),
);
const known = new Set(files);
const sources = new Map(files.map((f) => [f, readFileSync(join(SRC, f), "utf8")]));
const isClient = (f: string) => CLIENT.test(sources.get(f)!);

/** The file a specifier names, or null for a package. */
function resolve(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? relative(SRC, join(SRC, dirname(from), spec)) : null;
  if (base === null) return null;
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`, base].find((p) => known.has(p)) ?? null;
}

/** The names one statement brings in at run time, as their own file exports them; a default export goes by the name it's given. */
function valueNames(clause: string): string[] {
  const braces = /\{([\s\S]*)\}/.exec(clause)?.[1] ?? "";
  return braces.split(",").map((n) => n.replace(/\/\/[^\n]*/g, "").trim()).filter((n) => n && !n.startsWith("type ")).map((n) => n.replace(/^default as /, "").split(" as ")[0]!);
}

function clientValuesOnTheServer(): string[] {
  const queue = files.filter((f) => SERVER_ROOT.test(f) && !isClient(f));
  const seen = new Set(queue);
  const found: string[] = [];
  for (const file of queue) {
    for (const [, clause, spec] of sources.get(file)!.matchAll(FROM)) {
      const target = resolve(file, spec!);
      if (!target) continue;
      if (isClient(target)) found.push(...valueNames(clause!).filter((n) => !COMPONENT.test(n)).map((n) => `${file} takes ${n} from ${target}`));
      else if (!seen.has(target)) {
        seen.add(target);
        queue.push(target);
      }
    }
  }
  return found;
}

describe("no plain function or constant from a browser file on the server", () => {
  it("reads the whole tree", () => {
    expect(files.length).toBeGreaterThan(1500);
    expect(files.filter(isClient).length).toBeGreaterThan(400);
    expect(existsSync(join(SRC, "app"))).toBe(true);
  });

  it("finds none", () => {
    expect(clientValuesOnTheServer()).toEqual([]);
  });
});
