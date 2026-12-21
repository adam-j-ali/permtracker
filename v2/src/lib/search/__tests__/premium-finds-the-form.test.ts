import { describe, expect, it } from "vitest";

import { matchScore } from "@/lib/search/paletteRank";
import { staticIndex } from "@/lib/search/siteIndex";

/**
 * A form's premium figures (how long a premium case usually takes, the clock met and missed) sit on that form's
 * processing time page, so the words for premium processing with a form's name find that page first, read with the
 * palette's own matcher as backlog-finds-the-form.test.ts reads it.
 */
const ranked = (typed: string) =>
  staticIndex()
    .map((e) => ({ href: e.href, score: matchScore(typed, { name: e.label, keywords: e.keywords, ...(e.aliases ? { aliases: e.aliases } : {}) }) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.href);

describe("premium processing with a form's name finds that form's page", () => {
  it.each([
    ["i-129 premium processing", "/uscis-processing-times/i-129"],
    ["i129 premium", "/uscis-processing-times/i-129"],
    ["i-140 premium processing", "/uscis-processing-times/i-140"],
    ["i-765 premium processing", "/uscis-processing-times/i-765"],
    ["i-539 premium", "/uscis-processing-times/i-539"],
  ])("“%s” leads with %s", (typed, href) => {
    expect(ranked(typed)[0]).toBe(href);
  });

  it("a premium refund finds the premium forms' pages", () => {
    expect(ranked("premium refund")).toContain("/uscis-processing-times/i-129");
  });

  it("a form USCIS sells no premium for carries no premium words", () => {
    expect(staticIndex().find((e) => e.href === "/uscis-processing-times/i-485")?.keywords).not.toMatch(/premium/);
  });
});
