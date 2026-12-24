import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { OWN_RESULTS_OPEN } from "@/lib/search/ownNumbers";

/**
 * The Privacy Policy names the mark that lets the public lookup boxes offer a signed-in person's own numbers
 * (src/components/search/useOwnNumbers.ts), with the sentence the owner approved, in section 12's local storage list.
 * It ships with the boxes, in the same release.
 */

const root = process.cwd();
const page = readFileSync(join(root, "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
  .replace(/&apos;/g, "'")
  .replace(/\s+/g, " ");

describe("the privacy page and the lookup boxes' own numbers", () => {
  it("carries the approved sentence in the local storage list while the boxes offer own numbers", () => {
    expect(existsSync(join(root, "src/components/search/useOwnNumbers.ts"))).toBe(true);
    const at = page.indexOf(
      "a mark that you're signed in on this device, so the case, receipt and visa bulletin boxes on our public pages can offer your own numbers, and a lookup's result can say the number is already on your case; the numbers come from your account each time a box or a result opens and are never kept in your browser, and signing out removes the mark",
    );
    expect(at).toBeGreaterThan(page.indexOf('id="cookies-local-storage"'));
  });

  it("names a lookup's result before one says the number is already on your case", () => {
    if (OWN_RESULTS_OPEN) expect(page).toContain("a lookup's result can say the number is already on your case");
  });
});
