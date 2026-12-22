import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * "Today" on a server page is the Eastern day (easternDay in convex/lib/time.ts, the same rule as the scripts'
 * et_today): DOL works on Eastern days, and the UTC date is already tomorrow from about 8 PM Eastern, so an estimate
 * or a "days left" counted from it is a day off every evening.
 *
 * The three below keep the UTC date on purpose: two API routes only bound what a caller may ask for, by the latest day
 * any clock shows, and the sitemap's is a last resort when no page has a date. Eight pages were on this list until
 * Dec 21 2026, each counting a waiting case one day too long every evening. None may join it.
 */
const V2 = join(__dirname, "..", "..", "..");
const UTC_TODAY = /new Date\(\)\.toISOString\(\)\.(?:slice\(0, ?10\)|split\(["']T["']\)\[0\])/g;

const KEEPS_UTC: Record<string, number> = {
  "src/app/api/case-changes/route.ts": 1,
  "src/app/api/decided-cases/route.ts": 1,
  "src/app/sitemap.xml/route.ts": 1,
};

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "__tests__" ? [] : walk(p);
    return /\.tsx?$/.test(name) && !/\.(test|stories)\./.test(name) ? [p] : [];
  });
}

describe("a server page's today is the Eastern day", () => {
  it("catches the UTC date written either way", () => {
    expect("new Date().toISOString().slice(0, 10)".match(UTC_TODAY)).toHaveLength(1);
    expect('new Date().toISOString().split("T")[0]'.match(UTC_TODAY)).toHaveLength(1);
    expect("easternDay()".match(UTC_TODAY)).toBeNull();
  });

  it("takes the UTC date nowhere but the three listed", () => {
    const counts: Record<string, number> = {};
    for (const f of [join(V2, "src", "app"), join(V2, "src", "lib")].flatMap(walk)) {
      const src = readFileSync(f, "utf8");
      if (/^\s*["']use client["']/.test(src)) continue;
      const n = (src.match(UTC_TODAY) ?? []).length;
      if (n > 0) counts[relative(V2, f).split("\\").join("/")] = n;
    }
    expect(counts).toEqual(KEEPS_UTC);
  });
});
