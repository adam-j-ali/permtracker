/**
 * A shared style's name is defined once. Two rules named .month-name, written a month apart for two different charts, each
 * wore the other's: one chart's names went bold, and the other's grey on lime, under the contrast a reader needs. The
 * one-line `@apply` styles of the components layer are the ones pages share, so a name there twice is a mistake (a media
 * query's second rule is written out, never on one line).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
const names = [...css.matchAll(/^ {2}\.([a-z][a-z0-9-]*) \{ @apply /gm)].map((m) => m[1]!);

describe("shared styles", () => {
  it("each name is defined once", () => {
    expect(names.length).toBeGreaterThan(30);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});
