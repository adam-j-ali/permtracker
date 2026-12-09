import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The header's box and the homepage's box give the same answer with scripts off: both are plain GET forms to /find,
 * which sends the words to the page that answers them (src/app/find/route.ts). A second target would give one
 * number two answers.
 */
const read = (p: string) => readFileSync(join(__dirname, "../../..", p), "utf8");

describe("the site's search boxes", () => {
  it("submit to /find without scripts, the header's and the homepage's alike, from the one constant", () => {
    expect(read("src/lib/search/address.ts")).toMatch(/export const FIND_PATH = "\/find";/);
    for (const file of ["src/components/search/SiteSearch.tsx", "src/components/search/FindBox.tsx"]) {
      expect(read(file), file).toMatch(/action=\{FIND_PATH\}/);
    }
  });
});
