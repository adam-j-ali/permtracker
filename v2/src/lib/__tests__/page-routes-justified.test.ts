/**
 * Few pages, each with its job ("not too many pages ... filters and sort by"; one page per question). Every page
 * template in src/app (a page.tsx, dynamic ones included, since one [slug] is a whole family of pages) is listed in
 * scripts/data/page_routes.json. A new one is added under "added" with the day and the question it answers that no
 * other page does; a removed one comes off the list in the same change, so a removal is seen in review. Articles and
 * changelog entries are content, not templates, and aren't counted here.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..", "..");
const APP = join(ROOT, "src", "app");

interface PageRoutes {
  baselineDay: string;
  routes: string[];
  added: Record<string, { day: string; reason: string }>;
}

const LIST: PageRoutes = JSON.parse(readFileSync(join(ROOT, "scripts", "data", "page_routes.json"), "utf8"));

/** Every page.tsx under src/app as its route: route groups dropped, dynamic segments kept as written. */
function pageTemplates(dir = APP, seg = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (!statSync(full).isDirectory()) {
      if (entry === "page.tsx") out.push(seg || "/");
      continue;
    }
    if (entry.startsWith("_") || entry === "__tests__" || entry === "api") continue;
    out.push(...pageTemplates(full, entry.startsWith("(") ? seg : `${seg}/${entry}`));
  }
  return [...new Set(out)].sort();
}

describe("page templates", () => {
  const found = pageTemplates();
  const listed = new Set([...LIST.routes, ...Object.keys(LIST.added)]);

  it("are each listed, a new one with its day and the question only it answers", () => {
    const unlisted = found.filter((r) => !listed.has(r));
    expect(
      unlisted,
      "a new page template needs an entry under \"added\" in scripts/data/page_routes.json: the day and the question " +
        "it answers that no other page does (or merge it into the page that already answers it)",
    ).toEqual([]);
  });

  it("are listed only while they exist, so a removal shows in review", () => {
    const gone = [...listed].filter((r) => !found.includes(r));
    expect(gone, "take a removed page off scripts/data/page_routes.json in the same change").toEqual([]);
  });

  it("give a real reason and an ISO day for every page added since the baseline", () => {
    const weak = Object.entries(LIST.added).filter(
      ([, a]) => !/^\d{4}-\d{2}-\d{2}$/.test(a.day) || a.day < LIST.baselineDay || a.reason.trim().length < 30,
    );
    expect(weak.map(([r]) => r)).toEqual([]);
  });
});
