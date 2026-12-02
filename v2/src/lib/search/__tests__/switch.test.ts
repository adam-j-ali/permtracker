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

  it("is the one switch the route and both pages read", () => {
    const route = read("src/app/api/search/route.ts");
    expect(route).toMatch(/if \(!searchOn\(\)\) return NextResponse\.json\(\{ error: "not_found" \}, \{ status: 404 \}\)/);
    expect(route).not.toMatch(/process\.env\.SEARCH_API/);

    const search = read("src/app/(site)/(public)/case-search/page.tsx");
    expect(search).toMatch(/return searchOn\(\) \? <MasterSearchPage \/> : <EarlierCaseSearchPage \/>;/);
    // Off, the earlier search draws exactly as it did: its own component and its own route.
    expect(search).toMatch(/<UnifiedCaseSearch/);

    const decided = read("src/app/(site)/(public)/perm-cases/page.tsx");
    expect(decided).toMatch(/const master = searchOn\(\);/);
    expect(decided).toMatch(/<CaseBrowser meta=\{meta\}/);
    expect(decided).toMatch(/<LiveCaseBrowser/);
    expect(decided).toMatch(/<MasterSearch defaults=\{DECIDED_PERM\} \/>/);
  });
});
