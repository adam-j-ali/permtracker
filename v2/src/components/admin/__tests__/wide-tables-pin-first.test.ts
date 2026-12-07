/**
 * A wide admin table scrolls sideways on a phone, and its first column (what each row is) stays in view: `pin-first`
 * (src/app/globals.css). Dec 6 2026: the scorecard's label column scrolled away, leaving figures with no name.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const DIR = join(process.cwd(), "src/components/admin");
const WIDE = /<table\s+className="([^"]*\bmin-w-\[[^"]*)"/g;

describe("wide admin tables", () => {
  it("pin their first column", () => {
    const unpinned: string[] = [];
    for (const f of readdirSync(DIR).filter((n) => n.endsWith(".tsx"))) {
      for (const m of readFileSync(join(DIR, f), "utf8").matchAll(WIDE)) {
        if (!/\bpin-first\b/.test(m[1]!)) unpinned.push(f);
      }
    }
    expect(unpinned).toEqual([]);
  });

  it("have the rule in the stylesheet", () => {
    const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
    expect(css).toMatch(/\.pin-first :is\(thead, tbody, tfoot\) > tr > :first-child \{[^}]*position: sticky;[^}]*left: 0;/);
  });
});
