import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { sitePageFor } from "../../../test-utils/sitePages";

/**
 * Every address typed into the site's own code or articles is served by a page, a route or a file in this tree.
 *
 * It reads the source, never the network: asked of the live site, a link to a page this branch removed would pass. Until
 * Dec 28 2026 it read four parts of the homepage only, and "/uscis-first-in-first-out" sent people to
 * "/uscis-field-offices", a page that never existed, while the morning's crawl walks 40 pages of thousands.
 */

const ROOT = process.cwd();

function filesUnder(dir: string, ending: RegExp): string[] {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(join(ROOT, path)).isDirectory()) return name === "__tests__" ? [] : filesUnder(path, ending);
    return ending.test(name) && !/\.(test|stories|fixture)\./.test(name) ? [path] : [];
  });
}

/** The addresses a file types whole: `href="/x"`, `href: "/x"`, `action="/x"`, and an article's `](/x)`. */
function typedIn(path: string): string[] {
  const text = readFileSync(join(ROOT, path), "utf8");
  return [...text.matchAll(/(?:\b(?:href|action)(?:=\{?|:\s*)["'`]|\]\()(\/(?!\/)[^"'`)\s$]*)(?=["'`)\s])/g)].map((m) => m[1]!);
}

describe("addresses typed into the site", () => {
  const typed = [...filesUnder("src", /\.tsx?$/), ...filesUnder("content", /\.mdx$/)].flatMap((file) => typedIn(file).map((href) => ({ file, href })));

  it("reads the site's links at all", () => {
    expect(typed.length).toBeGreaterThan(1500);
    expect(typed.some(({ file }) => file.endsWith("HeroSection.tsx"))).toBe(true);
    expect(sitePageFor("/uscis-field-offices")).toBeNull();
  });

  it("each leads to something this tree serves", () => {
    const dead = typed.filter(({ href }) => sitePageFor(href) === null).map(({ file, href }) => `${file}: ${href}`);
    expect(dead).toEqual([]);
  });
});
