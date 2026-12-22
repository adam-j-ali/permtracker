import { describe, expect, it } from "vitest";

import { rankFuzzy } from "@/lib/fuzzy";
import { staticIndex } from "@/lib/search/siteIndex";

/**
 * A feature that lives inside a page is found by its own name: each of these words leads with the place it's switched
 * on or used. Ranked as the palette ranks, so "found" means among the first three.
 */
const top = (typed: string) =>
  rankFuzzy(typed, staticIndex(), (p) => [p.label, p.keywords], { limit: 3, min: 0.8 }).map((r) => r.item.href);

describe("features inside a page are found by name", () => {
  it.each([
    ["calendar sync", "/settings?tab=calendar-sync"],
    ["webhooks", "/settings?tab=api-keys"],
    ["export csv", "/settings?tab=support"],
    ["delete my account", "/settings?tab=support"],
    ["weekly summary", "/settings?tab=notifications"],
    ["reminders", "/settings?tab=notifications"],
    ["screen sharing", "/settings?tab=profile"],
    ["passport expiry", "/dashboard"],
    ["client link", "/cases"],
    ["dark mode", "/accessibility#dark-mode"],
    ["embed widget", "/badges"],
  ])("“%s” leads to %s", (typed, href) => {
    expect(top(typed)).toContain(href);
  });
});
