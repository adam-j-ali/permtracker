import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CLEARANCE_PASSAGE_MS } from "@/lib/net/clearance";

/**
 * The Privacy Policy's lines for the browser check on our data (Turnstile pre-clearance), approved word for word on
 * Nov 30 2026 (its opening and section 13's list of forms on Dec 22 2026) and shipped with the feature: Turnstile on pages that read our data, the signals it reads from the
 * page, and Cloudflare's cf_clearance cookie with its 30 minutes, the same passage the clearance code keeps.
 */
const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8")
  .replace(/&apos;/g, "'")
  .replace(/<\/?strong>/g, "")
  .replace(/\s+/g, " ");

describe("the Privacy Policy on the browser check", () => {
  it("says Turnstile guards the lists and searches and runs in the background on pages that read our data", () => {
    expect(page).toContain(
      "To protect our sign-up, password-reset, contact, review and consulate report forms, and the lists and searches that read our data, from automated abuse, we use Cloudflare Turnstile, operated by Cloudflare, Inc. On pages that read our data it runs in the background when the page opens, and most visitors never see it.",
    );
  });

  it("names the same forms where section 13 lists Cloudflare", () => {
    expect(page).toContain("Turnstile on our sign-up, password-reset, contact, review and consulate report forms and on the lists and searches that read our data");
  });

  it("says a change is asked about at sign-in or inside the feature that would use the information", () => {
    expect(page).toContain("either at their next sign-in or inside the feature that would use the information.");
    expect(page).not.toContain("will see the change at their next sign-in");
  });

  it("names the page, not only the forms, among the signals", () => {
    expect(page).toContain("Your interactions with the page (mouse movement, click timing)");
    expect(page).not.toContain("Your interactions with our forms");
  });

  it("lists the security cookie, for the passage the code keeps", () => {
    expect(page).toContain(
      "Security Cookie: when your browser passes Cloudflare's check, Cloudflare sets a cookie named cf_clearance on permtracker.app, so our case lookups, lists and searches answer without checking again for 30 minutes. It holds no personal information and isn't used to track you.",
    );
    expect(CLEARANCE_PASSAGE_MS).toBe(30 * 60_000);
  });

  it("is dated for the change, or a later one", () => {
    const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(page);
    expect(m).not.toBeNull();
    expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("November 30, 2026"));
  });
});
