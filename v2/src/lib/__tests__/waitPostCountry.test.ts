import { describe, expect, it } from "vitest";

import { FEATURED, waitPostCountry } from "@/lib/visaWaits";

describe("waitPostCountry", () => {
  it("puts every featured post in the country it's featured under", () => {
    for (const g of FEATURED) for (const post of g.posts) expect(waitPostCountry(post), post).toBe(g.country);
  });

  it("is null for a post it doesn't know, never a guess", () => {
    expect(waitPostCountry("Atlantis")).toBeNull();
  });
});
