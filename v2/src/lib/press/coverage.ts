/**
 * Stories that used the site's figures, one entry each, and the pages whose figures they used. A page shows each one
 * near its source line (CitedBy) and names it in its structured data (coverageSchema). Each entry links the story at
 * its own outlet, never a copy on an aggregator, and only once the story is published.
 */
import { longDate, monthYear } from "@convex/lib/months";

export interface Coverage {
  /** The outlet as it names itself. */
  outlet: string;
  /** The story's headline, as published. */
  story: string;
  /**
   * The link's words: what the story is about, so the link says where it goes. A story the site's own people wrote
   * says so here, so it never reads as an outlet's independent use of the figures.
   */
  about: string;
  /** Written by the site's own people: a list of stories says so beside the headline. */
  byUs?: true;
  href: string;
  /** The day it was published, Eastern (YYYY-MM-DD), or its month (YYYY-MM) where the outlet prints no day on it. */
  published: string;
  /** The site's pages whose figures the story used. */
  pages: readonly string[];
}

export const COVERAGE: readonly Coverage[] = [
  {
    outlet: "Immigration Analytics",
    story: "PERM Processing Times: The Wait Is Down to 278 Days. Here’s What Still Slows a Case",
    about: "a guest article by PERM Tracker's founders on how long PERM cases take and what still slows one",
    byUs: true,
    href: "https://immigration-analytics.com/2026/12/13/perm-processing-times-the-wait-is-down-to-278-days-heres-what-still-slows-a-case/",
    published: "2026-12-13",
    pages: ["/perm-queue", "/perm-rfi-audit", "/perm-employers/under-review"],
  },
  {
    outlet: "Dallas Express",
    story: "Dallas And Collin Counties Made The U.S. Top 10 For H-1B Filings",
    about: "its story on H-1B filings in Dallas and Collin counties and a Houston restaurant's PERM applications",
    href: "https://dallasexpress.com/state/texas-records-more-than-800000-h-1b-filings-since-2015-data-shows/",
    published: "2026-12-12",
    pages: ["/perm-employers/urban-bird-hot-chicken-llc"],
  },
  {
    outlet: "International Business Times",
    story:
      "Microsoft's Green Card Filings Reveal A Striking Pattern After Mass Layoffs. Trump's New Rule Could Freeze Sponsorships For Two Years.",
    about: "its story on green card filings at Microsoft after the company's 2025 layoffs",
    href: "https://www.ibtimes.com/microsoft-green-card-filings-after-2025-layoffs-3810211",
    published: "2026-11-25",
    pages: ["/perm-layoff-disclosures", "/perm-employers/under-review"],
  },
  {
    outlet: "Reuters",
    story: "India dominates US PERM applications",
    about: "its chart of PERM applications by the applicants' citizenship",
    href: "https://www.reuters.com/graphics/USA-VANCE/egvbgljanpq/media-embed.html",
    published: "2026-10",
    pages: ["/perm-countries"],
  },
];

/** When a story ran, in words: "November 25, 2026", or "October 2026" where only its month is known. */
export const publishedWords = (c: Pick<Coverage, "published">): string => longDate(c.published) ?? monthYear(c.published) ?? c.published;

/** The stories that used a page's figures, newest first. */
export function coverageOf(path: string): Coverage[] {
  return COVERAGE.filter((c) => c.pages.includes(path)).sort((a, b) => b.published.localeCompare(a.published));
}

/** A story as schema.org reads it: a news article about the page's data (a Dataset's `subjectOf`). */
export function coverageSchema(c: Coverage) {
  return {
    "@type": "NewsArticle",
    headline: c.story,
    url: c.href,
    datePublished: c.published,
    // The outlet stands as the author: a reporter's name never goes in this public repository.
    author: { "@type": "NewsMediaOrganization", name: c.outlet },
    publisher: { "@type": "NewsMediaOrganization", name: c.outlet },
  };
}
