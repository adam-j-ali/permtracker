import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { breadcrumbTrail } from "../breadcrumbs";

const names = (path: string) => breadcrumbTrail(path).map((c) => c.name);

describe("breadcrumbTrail", () => {
  it.each([
    ["/about", ["Home", "About"]],
    ["/tools", ["Home", "Data"]],
    ["/perm-case-status", ["Home", "Data", "PERM case status"]],
    ["/perm-employers/adobe-inc", ["Home", "Data", "Employers"]],
    ["/perm-employers/browse/a", ["Home", "Data", "Employers", "Browse employers A to Z", "A"]],
    ["/perm-queue/2025-11", ["Home", "Data", "PERM backlog", "November 2025"]],
    ["/perm-queue/2026-01/15", ["Home", "Data", "PERM backlog", "January 2026", "January 15"]],
    // The steps past PERM sit under After PERM (U1, Dec 1 2026).
    ["/visa-bulletin/2026-10", ["Home", "USCIS and visas", "Visa bulletin", "October 2026"]],
    ["/visa-bulletin/categories/eb2-india", ["Home", "USCIS and visas", "Visa bulletin", "By category", "EB-2, India"]],
    ["/perm-rfi-audit/rfi-issued", ["Home", "Data", "RFIs, audits and appeals", "RFI issued"]],
    ["/perm-queue", ["Home", "Data", "PERM backlog"]],
    // A day's decisions, under the board's section that holds them now.
    ["/perm-updates/2026-11-30", ["Home", "Data", "Today's decisions"]],
    ["/uscis-processing-times", ["Home", "USCIS and visas", "USCIS processing times"]],
    ["/uscis-receipt-blocks", ["Home", "USCIS and visas", "USCIS receipt blocks"]],
    ["/pwd-cases", ["Home", "Data", "Wage requests"]],
    ["/tools/perm-timeline-calculator", ["Home", "Data", "Timeline calculator"]],
    ["/tools/rfi-deadline", ["Home", "Data", "RFI and audit deadline"]],
    // A calculator nothing files under a step still has the calculators index above it.
    ["/tools/not-a-real-calculator", ["Home", "Data", "Calculators"]],
    // A calculator past PERM sits under After PERM alone, though its address is under /tools.
    ["/tools/priority-date-calculator", ["Home", "USCIS and visas", "Priority date calculator"]],
    // An article's own page renders the bar with its title (SiteBreadcrumbs pageName).
    ["/guides/what-emma-told-you", ["Home", "Guides"]],
    ["/privacy/", ["Home", "Privacy policy"]],
  ])("%s", (path, want) => {
    expect(names(path)).toEqual(want);
  });

  it("has no trail on the home page", () => {
    expect(breadcrumbTrail("/")).toEqual([]);
  });

  it("links every ancestor to a page that exists", () => {
    const routes = new Set<string>(JSON.parse(readFileSync("scripts/known-routes.json", "utf8")));
    routes.add("/");
    for (const path of ["/tools/perm-timeline-calculator", "/perm-employers/browse/a", "/visa-bulletin/2026-10"]) {
      // The last crumb is the page itself, which may be generated (a month).
      for (const crumb of breadcrumbTrail(path).slice(0, -1)) {
        expect(routes.has(crumb.href), `${path}: ${crumb.href}`).toBe(true);
      }
    }
  });

  it("names every top-level public page, so no page ships without a trail", () => {
    // Read from the page files themselves, so a new page is checked the day it lands.
    const root = join("src", "app", "(site)", "(public)");
    const pages = readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith("[") && !d.name.startsWith("("))
      .filter((d) => readdirSync(join(root, d.name)).includes("page.tsx"))
      .map((d) => `/${d.name}`);
    expect(pages.length).toBeGreaterThan(40);
    const unnamed = pages.filter((r) => breadcrumbTrail(r).at(-1)?.href !== r);
    expect(unnamed).toEqual([]);
  });
});
