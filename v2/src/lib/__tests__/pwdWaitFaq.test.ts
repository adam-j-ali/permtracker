/**
 * The wage request wait page answers, in words and from DOL's own table, the question people ask an AI ("How long is
 * DOL taking to issue prevailing wage determinations?"): the Nov 30 2026 grounded check cited other sites, and the
 * page's FAQ never asked it. The figure is DOL's, read live, never typed into the copy.
 */
import { describe, expect, it } from "vitest";

import { pwdWaitFaq, type DolPwdNow } from "../dolNow";

const now: DolPwdNow = {
  frontier: "June 2026",
  frontierShort: "Jun 2026",
  asOf: "September 30, 2026",
  wait: "3 to 4 months",
  otherFrontier: "May 2026",
};

describe("pwdWaitFaq", () => {
  it("asks the searched question and answers it with DOL's month, the wait and DOL's date", () => {
    const f = pwdWaitFaq(now);
    expect(f.q).toBe("How long is DOL taking to issue prevailing wage determinations?");
    expect(f.a).toContain("As of September 30, 2026, DOL is issuing PERM wage determinations on requests filed in June 2026, 3 to 4 months after they were filed.");
    expect(f.a).toContain("May 2026");
    expect(f.a).toMatch(/day yours was filed/);
  });

  it("still answers, without a figure, when DOL's table can't be read", () => {
    const f = pwdWaitFaq({ frontier: null, frontierShort: null, asOf: null, wait: null, otherFrontier: null });
    expect(f.q).toBe("How long is DOL taking to issue prevailing wage determinations?");
    expect(f.a).not.toMatch(/\d{4}/);
    expect(f.a.length).toBeGreaterThan(40);
  });
});
