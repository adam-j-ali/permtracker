/**
 * Press coverage of a page's figures (Nov 26 2026): one plain line near the page's source line naming the outlet, a
 * link to the story itself (never a copy on an aggregator), opening in a new tab, and the day it ran; the page's
 * structured data names the story too.
 */
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { CitedBy } from "../CitedBy";
import { COVERAGE, coverageOf, coverageSchema } from "@/lib/press/coverage";

describe("CitedBy", () => {
  it("names the outlet, links the story in a new tab, and gives the day it ran", () => {
    const { container } = render(<CitedBy path="/perm-layoff-disclosures" />);
    const text = container.textContent?.replace(/\s+/g, " ").trim() ?? "";
    expect(text).toContain("International Business Times used these figures in");
    expect(text).toContain("November 25, 2026");
    const link = screen.getByRole("link", { name: /its story on green card filings at Microsoft/ });
    expect(link.getAttribute("href")).toBe("https://www.ibtimes.com/microsoft-green-card-filings-after-2025-layoffs-3810211");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.textContent).toContain("(opens in a new tab)");
    // Inside a sentence the link flows with the words: never a flex box that drops the comma onto its own line.
    expect(link.className).not.toMatch(/(^|\s)inline-flex(\s|$)/);
    expect(link.querySelector("svg")?.getAttribute("class")).toMatch(/(^|\s)inline(\s|$)/);
  });

  it("gives the month alone where the outlet prints no day", () => {
    const { container } = render(<CitedBy path="/perm-countries" />);
    expect(container.textContent?.replace(/\s+/g, " ")).toContain("Reuters used these figures in its chart of PERM applications by the applicants' citizenship");
    expect(container.textContent).toContain("published in October 2026.");
  });

  it("shows nothing on a page no story used", () => {
    const { container } = render(<CitedBy path="/perm-wages" />);
    expect(container.textContent).toBe("");
  });

  it("lists a page's stories newest first", () => {
    const { container } = render(<CitedBy path="/perm-employers/under-review" />);
    const text = container.textContent?.replace(/\s+/g, " ") ?? "";
    expect(text.indexOf("Immigration Analytics used these figures")).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("Immigration Analytics")).toBeLessThan(text.indexOf("International Business Times"));
  });

  it("keeps a program name in a story's link words whole, so a phone never ends a line on \"H-\"", () => {
    const { container } = render(<CitedBy path="/perm-employers/urban-bird-hot-chicken-llc" />);
    expect(container.textContent?.replace(/\s+/g, " ")).toContain("Dallas Express used these figures in");
    const link = screen.getByRole("link", { name: /its story on H-1B filings in Dallas and Collin counties/ });
    expect(link.getAttribute("href")).toBe(
      "https://dallasexpress.com/state/texas-records-more-than-800000-h-1b-filings-since-2015-data-shows/",
    );
    const kept = [...link.querySelectorAll("span.whitespace-nowrap")].map((s) => s.textContent);
    expect(kept).toContain("H-1B");
  });
});

describe("the coverage list", () => {
  const routes = JSON.parse(readFileSync("scripts/known-routes.json", "utf8")) as unknown;
  const known = JSON.stringify(routes);
  /** One employer page, of the many drawn by the one employer route. */
  const EMPLOYER_PAGE = /^\/perm-employers\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
  const isStatic = (path: string) => known.includes(`"${path}"`);
  /** The file that draws a page: its own route, or the route every employer page shares. */
  const sourceOf = (path: string) =>
    !isStatic(path) && EMPLOYER_PAGE.test(path)
      ? "src/app/(site)/(public)/perm-employers/[slug]/page.tsx"
      : `src/app/(site)/(public)${path}/page.tsx`;

  it("links each story at its own outlet over https, with an ISO day, on pages the site has", () => {
    for (const c of COVERAGE) {
      expect(c.href.startsWith("https://")).toBe(true);
      expect(c.href, c.href).not.toMatch(/inkl\.com|news\.google|msn\.com\/.*\/ar-|yahoo\.com/);
      expect(c.published).toMatch(/^\d{4}-\d{2}(-\d{2})?$/);
      for (const p of c.pages) expect(isStatic(p) || EMPLOYER_PAGE.test(p), p).toBe(true);
    }
  });

  it("shows each story on every page whose figures it used", () => {
    for (const p of new Set(COVERAGE.flatMap((c) => c.pages))) {
      const file = sourceOf(p);
      expect(existsSync(file), `${p}: ${file}`).toBe(true);
      expect(readFileSync(file, "utf8"), `${p} draws no CitedBy line`).toMatch(/<CitedBy\b/);
    }
  });

  it("would catch a story on a page that draws no line", () => {
    expect(readFileSync(sourceOf("/perm-wages"), "utf8")).not.toMatch(/<CitedBy\b/);
    expect(sourceOf("/perm-employers/some-employer-llc")).toBe("src/app/(site)/(public)/perm-employers/[slug]/page.tsx");
    expect(sourceOf("/perm-employers/under-review")).toBe("src/app/(site)/(public)/perm-employers/under-review/page.tsx");
  });

  it("describes each story for search engines as a news article about the page's data", () => {
    const c = coverageOf("/perm-employers/under-review").find((s) => s.outlet === "International Business Times");
    expect(c).toBeTruthy();
    expect(coverageSchema(c!)).toEqual({
      "@type": "NewsArticle",
      headline: c!.story,
      url: c!.href,
      datePublished: "2026-11-25",
      author: { "@type": "NewsMediaOrganization", name: "International Business Times" },
      publisher: { "@type": "NewsMediaOrganization", name: "International Business Times" },
    });
  });
});
