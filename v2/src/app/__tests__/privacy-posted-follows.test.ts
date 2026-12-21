import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The Privacy Policy names the posted processing time follow (convex/postedAlerts.ts) with the sentence the owner
 * approved, word for word, among the emails asked for without an account. It ships with the follow, in the same
 * release, never before.
 */

const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
  .replace(/&apos;/g, "'")
  .replace(/\s+/g, " ");

describe("the privacy page and following a posted processing time", () => {
  it("carries the approved sentence in the alerts without an account", () => {
    const at = page.indexOf(
      "If you follow a USCIS form or field office's posted processing time, we keep your email address and what you follow, and email you when USCIS posts a new time for it, until you stop following",
    );
    expect(at).toBeGreaterThan(page.indexOf('id="email-alerts"'));
    expect(at).toBeGreaterThan(page.indexOf("If you follow a form and filing month without a receipt"));
  });

  it("is dated for the change, or a later one", () => {
    const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(page);
    expect(m).not.toBeNull();
    expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("December 21, 2026"));
  });
});
