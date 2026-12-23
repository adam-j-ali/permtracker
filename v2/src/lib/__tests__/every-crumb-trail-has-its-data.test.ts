import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { breadcrumbTrail, trailNamesPage } from "@/lib/breadcrumbs";
import { isArticlePath } from "@/lib/breadcrumbNames";

const PUBLIC = "src/app/(site)/(public)";

/** An address for each segment the files leave open. */
const SAMPLE: Record<string, string> = { "[month]": "2026-01", "[day]": "15", "[letter]": "a", "[stage]": "rfi-issued" };

function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? pages(join(dir, e.name)) : e.name === "page.tsx" ? [join(dir, e.name)] : [],
  );
}

/** A file and the parts it renders from (components, a sibling, the entity page's data), three deep. */
function sources(file: string, depth = 0): string[] {
  const text = readFileSync(file, "utf8");
  if (depth === 3) return [text];
  const parts = [...text.matchAll(/from "((?:@\/|\.)[^"]+)"/g)].flatMap(([, spec]) => {
    const base = spec!.startsWith("@/") ? `src/${spec!.slice(2)}` : join(dirname(file), spec!);
    const found = [`${base}.tsx`, ...(base.endsWith("entityPage") ? [`${base}.ts`] : [])].find(existsSync);
    // The bar writes lists for the pages the menus name, never for the others.
    return found && !/SiteBreadcrumbs|CrumbData/.test(found) ? sources(found, depth + 1) : [];
  });
  return [text, ...parts];
}

const WRITES = /<CrumbData |breadcrumbSchema\(|entityJsonLd\(|<ContentStructuredData|<StructuredData/;

describe("every page that shows a crumb trail carries its BreadcrumbList", () => {
  it("has its list from the bar, or writes it through the shared crumb part", () => {
    const missing = pages(PUBLIC).filter((file) => {
      const route = `/${relative(PUBLIC, dirname(file))}`;
      const path = route.replace(/\[[a-z]+\]/g, (s) => SAMPLE[s] ?? "some-name");
      const shown = breadcrumbTrail(path).length > 0 || isArticlePath(path);
      return shown && !trailNamesPage(path) && !sources(file).some((s) => WRITES.test(s));
    });
    expect(missing).toEqual([]);
  });

  it("writes a page's own list only through CrumbData, which stands down where the bar writes it", () => {
    const all = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? (e.name === "__tests__" ? [] : all(join(dir, e.name))) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : [],
      );
    const direct = all("src").filter(
      (f) => !/SiteBreadcrumbs|CrumbData/.test(f) && /schema=\{breadcrumbSchema\(/.test(readFileSync(f, "utf8")),
    );
    expect(direct).toEqual([]);
  });
});
