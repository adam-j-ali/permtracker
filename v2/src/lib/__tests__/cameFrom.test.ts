import { describe, expect, it } from "vitest";

import { outsideHost, restoreReferrer } from "../cameFrom";

describe("the site a visitor came from, past the browser check", () => {
  it("is a site's name alone, never an address, and never one of our own", () => {
    expect(outsideHost("https://www.google.com/search?q=G-100-26001-000001")).toBe("www.google.com");
    for (const none of ["https://permtracker.app/x", "https://press.permtracker.app/", "nonsense", "", null, "https://\"><script>/"]) {
      expect(outsideHost(none)).toBeNull();
    }
  });

  it("replaces only a referrer that names us", () => {
    const ours: Record<string, unknown> = { $referrer: "https://permtracker.app/perm-case-status?__cf_chl_tk=x", $referring_domain: "permtracker.app" };
    restoreReferrer(ours, "www.reddit.com");
    expect(ours).toEqual({ $referrer: "https://www.reddit.com/", $referring_domain: "www.reddit.com" });
    const direct: Record<string, unknown> = { $referrer: "$direct", $referring_domain: "$direct" };
    restoreReferrer(direct, "www.reddit.com");
    expect(direct.$referrer).toBe("$direct");
  });
});
