import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The databases keep no table statistics, so given a list of case numbers and an indexed status, SQLite picks the
 * status and reads every case that has it (399,000 rows for 26 numbers). A + before the column leaves only the numbers
 * to search by.
 */
const BARE = /case_number\s+IN\s*\([^)]*\)\s*AND\s+(?:current_status|status|is_final|to_status)\b/g;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === "__tests__" || e.name === "_generated" || e.name === "node_modules") return [];
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /\.(ts|tsx|py)$/.test(e.name) && !/\.test\.|^test_/.test(e.name) ? [path] : [];
  });
}

describe("a lookup by a list of case numbers", () => {
  it("finds the bare form it looks for", () => {
    expect("case_number IN (${q}) AND is_final = 1".match(BARE)).toHaveLength(1);
    expect("case_number IN (${q}) AND +is_final = 1".match(BARE)).toBeNull();
  });

  it("never leaves an indexed status for SQLite to search by", () => {
    const found = ["src", "convex", "scripts"].flatMap(files).flatMap((f) => (readFileSync(f, "utf8").match(BARE) ?? []).map((m) => `${f}: ${m}`));
    expect(found).toEqual([]);
  });
});
