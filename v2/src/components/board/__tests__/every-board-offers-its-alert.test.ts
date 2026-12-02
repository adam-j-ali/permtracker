/**
 * Every board offers the email alert for what it shows (U1 stage 6, Dec 2 2026): someone who has just found where their
 * case stands is one tap from being told when it moves. The PERM and wage request boards offer the month alert, the
 * USCIS board a block follow, and every board for case numbers links the case alert, which takes PERM, wage request,
 * LCA, H-2A, H-2B and CW-1 numbers alike.
 */
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { pageSource } from "../../../../test-utils/pageSource";

const page = (route: string) => pageSource(join(process.cwd(), "src/app/(site)/(public)", route, "page.tsx"));

describe("every board offers its alert", () => {
  it.each(["perm-queue", "pwd-cases", "lca-cases", "seasonal-cases"])("%s links the case alert", (route) => {
    expect(page(route)).toMatch(/href: "\/perm-case-alerts"|href="\/perm-case-alerts"/);
  });

  it("the USCIS board offers a block follow", () => {
    expect(page("uscis-receipt-blocks")).toContain("BlockFollowForm");
  });
});
