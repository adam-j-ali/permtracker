import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? (e.name === "__tests__" ? [] : files(join(dir, e.name))) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : [],
  );

/** Only a production build catches it: a prerendered page reading the address outside the boundary fails to build. */
describe("the how-soon picker", () => {
  it("sits inside SearchParamsBoundary everywhere it's drawn", () => {
    const using = files("src").filter((f) => /<HowSoon\s/.test(readFileSync(f, "utf8")));
    expect(using.length).toBeGreaterThan(2);
    for (const f of using) expect(readFileSync(f, "utf8"), f).toMatch(/<SearchParamsBoundary>\s*<HowSoon\s/);
  });
});
