import { describe, expect, it } from "vitest";

import { matchScore } from "@/lib/search/paletteRank";
import { staticIndex } from "@/lib/search/siteIndex";

/**
 * A feature a visitor can't name in the search box is a feature they can't find. Each word below is how someone asks
 * for a feature the site has, and it leads to the page that offers it or explains it: the alerts page for Telegram,
 * the day's USCIS decisions for "approved today", the attorney page for H-1B and H-2 case tracking and sharing a case
 * with a client, the extension's page for reading a USCIS account. Read with the palette's own matcher, as
 * renamed-pages-still-found.test.ts reads it.
 */
const found = (typed: string) =>
  staticIndex()
    .filter((e) => matchScore(typed, { name: e.label, keywords: e.keywords, ...(e.aliases ? { aliases: e.aliases } : {}) }) > 0)
    .map((e) => e.href);

describe("features are found by the words people use for them", () => {
  it.each([
    ["telegram alerts", "/perm-case-alerts"],
    ["telegram", "/perm-case-alerts"],
    ["uscis approvals today", "/uscis-decisions"],
    ["approved today uscis", "/uscis-decisions"],
    ["h-2b case tracking", "/for-attorneys"],
    ["h1b case management", "/for-attorneys"],
    ["share case with client", "/for-attorneys"],
    ["myuscis extension", "/extension"],
    ["read my uscis account", "/extension"],
    ["immigration judge asylum grant rate", "/immigration-judges"],
    ["bia appeal how long", "/immigration-appeals"],
    ["board of immigration appeals", "/immigration-appeals"],
  ])("“%s” finds %s", (typed, href) => {
    expect(found(typed)).toContain(href);
  });
});
