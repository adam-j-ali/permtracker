import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every navigation a page starts in code goes through pushWithProgress (lib/navigationProgress.ts), so the bar along
 * the top shows for it the way it does for a link or a form: a bare router.push left the old page standing with no
 * sign the pick had landed (Dec 7 2026). router.replace stays bare: it rewrites the address of the page in hand.
 */
const SRC = join(__dirname, "..", "..");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" || name === "__tests__" ? [] : walk(p);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name) ? [p] : [];
  });
}

describe("code-started navigations show the progress bar", () => {
  it("never calls router.push directly", () => {
    const bare = walk(SRC)
      .filter((p) => !p.endsWith("lib/navigationProgress.ts"))
      // Code only: a comment may name router.push to explain itself.
      .filter((p) => /\brouter\.push\(/.test(readFileSync(p, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "")))
      .map((p) => relative(SRC, p));
    expect(bare).toEqual([]);
  });
});
