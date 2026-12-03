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

  it("is the one switch the route and the decided-case page read", () => {
    const route = read("src/app/api/search/route.ts");
    expect(route).toMatch(/if \(!searchOn\(\)\) return NextResponse\.json\(\{ error: "not_found" \}, \{ status: 404 \}\)/);
    expect(route).not.toMatch(/process\.env\.SEARCH_API/);

    // The earlier search retired in Dec 2026: the page is the master search alone, and its old route says reload.
    const search = read("src/app/(site)/(public)/case-search/page.tsx");
    expect(search).toMatch(/return <MasterSearchPage \/>;/);
    expect(search).not.toMatch(/UnifiedCaseSearch|EarlierCaseSearchPage/);
    expect(read("src/app/api/case-search/route.ts")).toMatch(/status: 410/);

    const decided = read("src/app/(site)/(public)/perm-cases/page.tsx");
    expect(decided).toMatch(/const master = searchOn\(\);/);
    expect(decided).toMatch(/<CaseBrowser meta=\{meta\}/);
    expect(decided).toMatch(/<LiveCaseBrowser/);
    expect(decided).toMatch(/<MasterSearch defaults=\{DECIDED_PERM\} \/>/);
  });
});
