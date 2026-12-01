import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The Privacy Policy names the daily email of the USCIS receipt blocks that moved (B3, Dec 1 2026), with the line the
 * owner approved: an email asked for without an account, keeping what every other such alert keeps. It ships with the
 * email, in the same release.
 */

const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/\s+/g, " ");

describe("the privacy page and the daily email of the blocks that moved", () => {
  it("lists it among the emails asked for without an account", () => {
    expect(page).toContain(
      "when the cases in a USCIS receipt block you follow move, or once a day with the USCIS receipt blocks whose cases moved.",
    );
  });

  it("is dated for the change, or a later one", () => {
    const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(page);
    expect(m).not.toBeNull();
    expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("December 2, 2026"));
  });

  it("names it among what's kept for each", () => {
    expect(page).toContain("an employer’s page, a receipt block, or the daily summary), the page you signed up on");
  });
});
