import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PAGE_RECORD, SITEMAP_PAGES, knownPaths, knownRoutes, llmsList } from "@/lib/pageRecord";

/**
 * The record every public page joins once (src/lib/pageRecord.ts), read three ways: the sitemap's pages.xml, llms.txt
 * and scripts/known-routes.json. These hold the record itself; page-lists-unchanged.test.ts holds what it writes.
 */

const V2 = join(__dirname, "..", "..", "..");

/** Every page template's route under src/app, route groups dropped. */
function appRoutes(dir = join(V2, "src", "app"), out = new Set<string>()): Set<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) appRoutes(p, out);
    else if (/^page\.(tsx|mdx)$/.test(name)) {
      const segs = p.slice(join(V2, "src", "app").length).split(/[\\/]/).slice(0, -1);
      out.add(`/${segs.filter((s) => s && !s.startsWith("(") && !s.startsWith("@")).join("/")}`);
    }
  }
  return out;
}

describe("the page record", () => {
  it("names each page once", () => {
    const paths = PAGE_RECORD.map((p) => p.path);
    expect(paths.length).toBeGreaterThan(120);
    expect(paths.filter((p, i) => paths.indexOf(p) !== i)).toEqual([]);
  });

  it("gives each sitemap page its own place", () => {
    const places = SITEMAP_PAGES.map((p) => p.sitemap);
    expect(places.length).toBeGreaterThan(100);
    expect(places.filter((n, i) => places.indexOf(n) !== i)).toEqual([]);
    expect(places.every((n) => Number.isFinite(n) && n > 0)).toBe(true);
  });

  it("lists in the sitemap only pages with a template of their own", () => {
    const routes = appRoutes();
    expect(routes.size).toBeGreaterThan(100);
    expect(SITEMAP_PAGES.filter((p) => !routes.has(p.path)).map((p) => p.path)).toEqual([]);
  });

  it("names a card only once its file is drawn", () => {
    const cards = PAGE_RECORD.flatMap((p) => (p.card === undefined ? [] : [p.card]));
    expect(cards.length).toBeGreaterThan(90);
    expect(cards.filter((c) => !existsSync(join(V2, "public", "og", `${c}.jpg`)))).toEqual([]);
    // A card is named in the sitemap beside its page, so a page out of the sitemap has none to name.
    expect(PAGE_RECORD.filter((p) => p.card !== undefined && p.sitemap === undefined).map((p) => p.path)).toEqual([]);
  });

  it("keeps an entry standing for a family out of the sitemap and known-routes: its pages are listed as a family", () => {
    const families = PAGE_RECORD.filter((p) => p.family !== undefined);
    expect(families.length).toBeGreaterThan(0);
    expect(families.filter((p) => p.sitemap !== undefined || p.known === true).map((p) => p.path)).toEqual([]);
  });

  it("files every page llms.txt lists under one of its lists, a description with each but the legal pages", () => {
    for (const list of ["data", "product", "content"] as const) {
      const entries = llmsList(list);
      expect(entries.length, list).toBeGreaterThan(0);
      expect(entries.filter((p) => !p.about).map((p) => p.path), list).toEqual([]);
    }
    expect(llmsList("legal").filter((p) => p.about !== undefined).map((p) => p.path)).toEqual([]);
  });

  it("lists each known route once", () => {
    const paths = knownPaths();
    expect(paths.length).toBeGreaterThan(200);
    expect(paths.filter((p, i) => paths.indexOf(p) !== i)).toEqual([]);
  });

  it("keeps known-routes.json's order, drops a route gone from the record and adds a new one at the end", () => {
    const wanted = knownPaths();
    const reversed = [...wanted].reverse();
    expect(knownRoutes(reversed)).toEqual(reversed);
    expect(knownRoutes(["/no-such-page", ...wanted.slice(1)])).toEqual([...wanted.slice(1), wanted[0]]);
  });

  it("is written the way scripts/audit_page_registration.py reads it: `sitemap` on the line after `path`", () => {
    const src = readFileSync(join(V2, "src", "lib", "pageRecord.ts"), "utf8");
    const read = [...src.matchAll(/^ +path: "(\/[\w\-/]*)",\n +sitemap: \d+,$/gm)].map((m) => m[1]);
    expect(new Set(read)).toEqual(new Set(SITEMAP_PAGES.map((p) => p.path)));
  });
});
