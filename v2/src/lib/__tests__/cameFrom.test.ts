import { describe, expect, it } from "vitest";

import { outsideHost, showTrueReferrer, trueReferrer } from "../cameFrom";

describe("the site a visitor came from, past the browser check", () => {
  it("is a site's name alone, never an address, and never one of our own", () => {
    expect(outsideHost("https://www.google.com/search?q=G-100-26001-000001")).toBe("www.google.com");
    for (const none of ["https://permtracker.app/x", "https://press.permtracker.app/", "nonsense", "", null, "https://\"><script>/"]) {
      expect(outsideHost(none)).toBeNull();
    }
  });

  it("names the outside site in place of ours, for every later reader", () => {
    const own = "https://permtracker.app/perm-case-status?__cf_chl_tk=x";
    expect(trueReferrer(own, "www.reddit.com")).toBe("https://www.reddit.com/");
    expect(trueReferrer("", "www.reddit.com")).toBe("");
    const mark = document.createElement("span");
    mark.setAttribute("data-came-from", "www.reddit.com");
    document.body.appendChild(mark);
    Object.defineProperty(document, "referrer", { configurable: true, get: () => own });
    showTrueReferrer();
    expect(document.referrer).toBe("https://www.reddit.com/");
    mark.remove();
  });
});
