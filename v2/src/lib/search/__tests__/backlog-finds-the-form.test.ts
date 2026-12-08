import { describe, expect, it } from "vitest";

import { matchScore } from "@/lib/search/paletteRank";
import { staticIndex } from "@/lib/search/siteIndex";

/**
 * "I-485 backlog" is the question of how many are waiting and how fast USCIS decides them, and each form's processing
 * time page answers both on its first screen (USCIS's median and the count waiting at the quarter's end). The palette's
 * best match for a form's backlog is that form's page, never the PERM backlog.
 */
const best = (typed: string) => {
  const scored = staticIndex()
    .map((e) => ({ href: e.href, score: matchScore(typed, { name: e.label, keywords: e.keywords, ...(e.aliases ? { aliases: e.aliases } : {}) }) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored[0]?.href;
};

describe("a form's backlog finds that form's page", () => {
  it.each([
    ["i-485 backlog", "/uscis-processing-times/i-485"],
    ["i485 backlog", "/uscis-processing-times/i-485"],
    ["i-140 backlog", "/uscis-processing-times/i-140"],
    ["i-140 pending", "/uscis-processing-times/i-140"],
    ["how many i-485 pending", "/uscis-processing-times/i-485"],
    ["i-765 backlog", "/uscis-processing-times/i-765"],
  ])("“%s” leads with %s", (typed, href) => {
    expect(best(typed)).toBe(href);
  });

  it("the PERM backlog still answers a plain “perm backlog”", () => {
    expect(best("perm backlog")).toBe("/perm-queue");
  });
});

describe("a page in two lists keeps the words of both", () => {
  it("the I-485 page answers to adjustment of status, its form words", () => {
    expect(best("adjustment of status processing time")).toBe("/uscis-processing-times/i-485");
  });
  it("each page appears once", () => {
    const hrefs = staticIndex().map((e) => e.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});
