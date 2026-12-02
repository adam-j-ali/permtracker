/**
 * A rule's explainer link is built from an article's file name, so the address it gives is held to our own article
 * routes: a fixed "/blog/", "/guides/" or "/changelog/" prefix and a plain slug, never whatever a file happens to be
 * called.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/content", () => ({
  getAllPosts: () => [
    { type: "blog", slug: "proposed-perm-rule-rin-1205-ac29", meta: {} },
    { type: "guides", slug: "h-2b-cap-rule-rin-1205-ac30", meta: {} },
    { type: "blog", slug: "Bad Name/../x-rin-1615-ac10", meta: {} },
    { type: "blog", slug: 'x"onmouseover=y-rin-1615-ac11', meta: {} },
    { type: "blog", slug: "no-rule-named-here", meta: {} },
  ],
}));

const { ruleExplainers } = await import("../ruleExplainers");

describe("ruleExplainers", () => {
  it("links a rule to the article whose address names its RIN, under that article's own route", () => {
    const got = ruleExplainers();
    expect(got.get("1205-AC29")).toBe("/blog/proposed-perm-rule-rin-1205-ac29");
    expect(got.get("1205-AC30")).toBe("/guides/h-2b-cap-rule-rin-1205-ac30");
  });

  it("leaves out an article whose file name isn't a plain slug", () => {
    const got = ruleExplainers();
    expect(got.has("1615-AC10")).toBe(false);
    expect(got.has("1615-AC11")).toBe(false);
  });

  it("gives only addresses on our own article routes", () => {
    for (const href of ruleExplainers().values()) {
      expect(href).toMatch(/^\/(blog|guides|changelog)\/[a-z0-9-]+$/);
    }
  });
});
