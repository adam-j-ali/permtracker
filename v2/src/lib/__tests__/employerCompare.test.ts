/**
 * The employer comparison's address (src/lib/employerCompare.ts): links people saved with two employers must still
 * open those two, and an address can't make the page read more than four.
 */
import { describe, expect, it } from "vitest";

import { compareHref, compareSlugs } from "@/lib/employerCompare";

describe("compareSlugs", () => {
  it("reads an old two-employer link as it always did", () => {
    expect(compareSlugs({ a: "microsoft-corporation", b: "apple-inc" })).toEqual(["microsoft-corporation", "apple-inc"]);
  });

  it("reads up to four, in order, skipping a gap", () => {
    expect(compareSlugs({ a: "w", b: "x", c: "y", d: "z" })).toEqual(["w", "x", "y", "z"]);
    expect(compareSlugs({ a: "x", c: "y" })).toEqual(["x", "y"]);
    expect(compareSlugs({ a: "w", b: "x", c: "y", d: "z", e: "v" })).toHaveLength(4);
  });

  it("leaves out a slug that isn't one, or one already named", () => {
    expect(compareSlugs({ a: "x", b: "x", c: "Not A Slug", d: "y" })).toEqual(["x", "y"]);
    expect(compareSlugs({ a: ["x", "q"], b: "" })).toEqual(["x"]);
    expect(compareSlugs({})).toEqual([]);
  });
});

describe("compareHref", () => {
  it("writes the keys in order, each employer once, four at most", () => {
    expect(compareHref(["x", "y"])).toBe("/perm-employers/compare?a=x&b=y");
    expect(compareHref(["w", "x", "x", "y", "z", "v"])).toBe("/perm-employers/compare?a=w&b=x&c=y&d=z");
    expect(compareHref([])).toBe("/perm-employers/compare");
  });

  it("round-trips through compareSlugs", () => {
    const href = compareHref(["a-co", "b-co", "c-co"]);
    expect(compareSlugs(Object.fromEntries(new URL(href, "https://x.test").searchParams))).toEqual(["a-co", "b-co", "c-co"]);
  });
});
