import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Every fold's arrow is one class, `fold-caret` (globals.css): sideways while the fold is shut, down once it's open. It
 * follows the summary or the `aria-expanded` button it sits in, so no part turns an arrow of its own.
 */
const SRC = join(process.cwd(), "src");

/** Arrows that aren't a fold's: a menu or month picker that drops over the page, and the handle of the side drawer. */
const NOT_FOLDS = new Set(["components/layout/Header.tsx", "components/calendar/CalendarToolbar.tsx", "components/tools/DataRail.tsx"]);

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx") && !f.includes("__tests__") && !/\.(test|stories)\.tsx$/.test(f))
  .map((f) => ({ name: relative(SRC, join(SRC, f)), src: readFileSync(join(SRC, f), "utf8") }));

/** The names of the files turning an arrow by hand: a half turn on a class, or an up arrow swapped in for a down one. */
export function handTurned(list: readonly { name: string; src: string }[]): string[] {
  return list
    .filter(({ name }) => !NOT_FOLDS.has(name))
    .filter(({ src }) => /(?<![\w-])rotate-180(?![\w-])/.test(src) || /\?\s*\(?\s*<CaretUpIcon[\s\S]{0,120}?:\s*\(?\s*<CaretDownIcon/.test(src))
    .map(({ name }) => name);
}

describe("fold arrows", () => {
  it("reads the site's parts", () => {
    expect(files.length).toBeGreaterThan(500);
    expect(files.filter((f) => f.src.includes("fold-caret")).length).toBeGreaterThan(50);
  });

  it("turn in one place", () => {
    expect(handTurned(files)).toEqual([]);
  });

  it("catches a half turn and a swapped arrow", () => {
    expect(
      handTurned([
        { name: "a.tsx", src: '<CaretDownIcon className="size-4 group-open:rotate-180" />' },
        { name: "b.tsx", src: "{open ? (\n <CaretUpIcon />\n) : (\n <CaretDownIcon />\n)}" },
        { name: "c.tsx", src: '<CaretDownIcon className="fold-caret size-4" />' },
      ]),
    ).toEqual(["a.tsx", "b.tsx"]);
  });

  it("point sideways when shut", () => {
    const css = readFileSync(join(SRC, "app/globals.css"), "utf8");
    const rule = css.slice(css.indexOf('details:not([open]) > summary .fold-caret'));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/\[aria-expanded="false"\] \.fold-caret \{\s*rotate: -90deg;/);
  });
});
