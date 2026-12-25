import { describe, expect, it } from "vitest";

import { holdsOneThing } from "../mdx-components";

describe("a link in an article's table cell", () => {
  it("gets a full tap target alone, and stays in its sentence otherwise", () => {
    const link = <a href="/x">the wait</a>;
    expect(holdsOneThing(link)).toBe(true);
    expect(holdsOneThing([" ", link, " "])).toBe(true);
    expect(holdsOneThing(["See ", link, "."])).toBe(false);
    expect(holdsOneThing([link, link])).toBe(false);
    expect(holdsOneThing("Words")).toBe(false);
  });
});
