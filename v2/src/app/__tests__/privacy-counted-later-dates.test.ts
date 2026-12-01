import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The Privacy Policy names the steps after the I-140 that a counted case adds to the public figures (Dec 2 2026), with
 * the approved line: they count only once the account accepted this version (convex/lib/countedCaseDates.ts).
 */

const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/"\s*\+\s*"/g, "").replace(/\s+/g, " ");

describe("the privacy page and a counted case's later dates", () => {
  it("names each later step, and that they count only once this version is accepted", () => {
    expect(page).toContain(
      "After the I-140, the day an I-485 was filed, its biometrics appointment, its interview and the day it was decided, the day a work permit and a travel document were approved, the day of a consulate's interview and the day the green card arrived count too, once you've accepted this version of the policy",
    );
  });
});
