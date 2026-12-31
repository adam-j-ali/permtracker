/**
 * One switch for the master search: the route answers and the two pages draw it together, and until it's on both
 * pages keep the searches readers use today.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { searchOn } from "../switch";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

afterEach(() => vi.unstubAllEnvs());

describe("searchOn", () => {
  it("is on only when SEARCH_API says on", () => {
    vi.stubEnv("SEARCH_API", "");
    expect(searchOn()).toBe(false);
    vi.stubEnv("SEARCH_API", "true");
    expect(searchOn()).toBe(false);
    vi.stubEnv("SEARCH_API", "on");
    expect(searchOn()).toBe(true);
  });

  it("is the one switch the route and every page with a list read", () => {
    const route = read("src/app/api/search/route.ts");
    expect(route).toMatch(/if \(!searchOn\(\)\) return NextResponse\.json\(\{ error: "not_found" \}, \{ status: 404 \}\)/);
    expect(route).not.toMatch(/process\.env\.SEARCH_API/);

    // The earlier search retired in Dec 2026: the page is the master search alone, and its old route says reload.
    const search = read("src/app/(site)/(public)/case-search/page.tsx");
    expect(search).toMatch(/return <MasterSearchPage \/>;/);
    expect(search).not.toMatch(/UnifiedCaseSearch|EarlierCaseSearchPage/);
    expect(read("src/app/api/case-search/route.ts")).toMatch(/status: 410/);

    // Dec 9 2026: one engine for every list. Each page draws the one search, and with the switch off it says the list
    // is paused (MasterSearch `paused`) rather than drawing another engine.
    for (const page of [
      "src/app/(site)/(public)/case-search/MasterSearchPage.tsx",
      "src/app/(site)/(public)/perm-cases/page.tsx",
      "src/app/(site)/(public)/perm-queue/[month]/page.tsx",
      "src/app/(site)/(public)/pwd-cases/page.tsx",
      "src/app/(site)/(public)/lca-cases/page.tsx",
      "src/app/(site)/(public)/seasonal-cases/page.tsx",
    ]) {
      const src = read(page);
      expect(src, page).toMatch(/paused=\{!searchOn\(\)\}/);
      expect(src, page).not.toMatch(/process\.env\.SEARCH_API|CaseBrowser/);
    }
    expect(read("src/app/(site)/(public)/perm-cases/page.tsx")).toMatch(/<MasterSearch\s+preset=\{PERM_CASES\}/);
    for (const board of ["pwd-cases", "lca-cases", "seasonal-cases"]) {
      expect(read(`src/app/(site)/(public)/${board}/page.tsx`), board).toMatch(/<BoardCaseList\b/);
    }
  });
});
