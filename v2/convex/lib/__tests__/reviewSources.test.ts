import { describe, expect, it } from "vitest";

import { REVIEW_VIA_LABEL, REVIEW_VIAS, reviewViaOf } from "../reviewSources";

describe("reviewViaOf", () => {
  it("keeps a source from the list and drops anything else", () => {
    expect(reviewViaOf("welcome-email")).toBe("welcome-email");
    expect(reviewViaOf("telegram")).toBe("telegram");
    expect(reviewViaOf("evil")).toBeUndefined();
    expect(reviewViaOf(5)).toBeUndefined();
    expect(reviewViaOf(undefined)).toBeUndefined();
  });

  it("names every source for the admin page", () => {
    for (const s of REVIEW_VIAS) expect(REVIEW_VIA_LABEL[s].length).toBeGreaterThan(2);
  });
});
