import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import PAGE_DATES from "@/lib/sitemap/page-dates.json";
import {
  bulletinMonthDate,
  changed,
  DATE_SOURCE,
  employerOwnDate,
  publishedEmployerDate,
  OWN_DATE,
  pageDate,
  routeOf,
  TEMPLATE_DAY,
  updatesDayDate,
} from "@/lib/pageDates";

const dates = PAGE_DATES as Record<string, string>;
const ROOT = path.resolve(__dirname, "../../..");

describe("pageDate", () => {
  it("is the code's day when the page prints no figures", () => {
    expect(pageDate("/terms", { dol: "2099-01-01" })).toBe(dates["/terms"]);
  });

  it("is the figures' day when they moved after the code did", () => {
    expect(pageDate("/perm-by-state", { dol: "2099-01-01" })).toBe("2099-01-01");
    expect(pageDate("/perm-queue", { sweep: "2099-01-02" })).toBe("2099-01-02");
    expect(pageDate("/blog", { posts: "2099-01-03" })).toBe("2099-01-03");
  });

  it("is never older than the code, however old the figures", () => {
    expect(pageDate("/perm-processing-times", { dol: "2001-01-01" })).toBe(changed("/perm-processing-times"));
  });

  it("falls back to the code's day when a source is missing", () => {
    expect(pageDate("/perm-processing-times", {})).toBe(changed("/perm-processing-times"));
  });

  it("dates an older bulletin by its code alone and the newest by the day this site first held it", () => {
    expect(bulletinMonthDate(false, { bulletin: "2099-01-01" })).toBe(changed("/visa-bulletin/[month]"));
    expect(bulletinMonthDate(true, { bulletin: "2099-01-01" })).toBe("2099-01-01");
    // DOL's processing-times stamp says nothing about a bulletin (Nov 2 2026: the November bulletin read
    // "Updated October 21", DOL's day, where the site first held it on October 22).
    expect(bulletinMonthDate(true, { dol: "2099-01-01" })).toBe(changed("/visa-bulletin/[month]"));
  });

  it("dates a day's decisions page by its last check while DOL works it, and by the morning it closed after", () => {
    // Nov 19 2026: the page for that day, counts rising, read "Updated November 11", the template's day.
    const template = changed("/perm-updates/[day]");
    expect(updatesDayDate("2099-03-04", false, { sweep: "2099-03-04" })).toBe("2099-03-04");
    expect(updatesDayDate("2099-03-03", true, { sweep: "2099-03-09" })).toBe("2099-03-04");
    // Never later than the last check, and never before the template changed what the page says.
    expect(updatesDayDate("2099-03-03", true, { sweep: "2099-03-03" })).toBe("2099-03-03");
    expect(updatesDayDate("2000-01-03", true, { sweep: "2099-03-09" })).toBe(template);
    expect(updatesDayDate("2099-03-04", false, {})).toBe(template);
    expect(OWN_DATE.has("/perm-updates/[day]")).toBe(true);
  });

  it("dates the bulletin pages by the bulletin and the published-file lists by DOL's files", () => {
    for (const r of ["/visa-bulletin", "/visa-bulletin/family", "/visa-bulletin/categories", "/visa-bulletin/categories/[line]"]) {
      expect(pageDate(r, { bulletin: "2099-02-02", dol: "2099-03-03" }), r).toBe("2099-02-02");
    }
    for (const r of [
      "/perm-employers",
      "/perm-attorneys",
      "/perm-wages",
      "/perm-employers/browse",
      "/perm-attorneys/browse",
      "/perm-wages/browse",
      "/perm-employers/browse/[letter]",
      "/perm-attorneys/browse/[letter]",
      "/perm-wages/browse/[letter]",
    ]) {
      expect(pageDate(r, { corpus: "2099-04-04", dol: "2099-05-05" }), r).toBe("2099-04-04");
    }
  });

  it("dates an unpublished employer by its own cases, else the sweep", () => {
    expect(employerOwnDate("2099-05-05", { sweep: "2099-01-01" })).toBe("2099-05-05");
    expect(employerOwnDate(null, { sweep: "2099-01-01" })).toBe("2099-01-01");
    expect(employerOwnDate(null, {})).toBe(changed("/perm-employers/[slug]"));
  });

  it("dates a published employer by its newest live change when that's newer than the template's day", () => {
    expect(publishedEmployerDate("2099-12-18", { corpus: "2099-11-30" })).toBe("2099-12-18");
    expect(publishedEmployerDate("2000-01-01", { corpus: "2099-11-30" })).toBe(pageDate("/perm-employers/[slug]", { corpus: "2099-11-30" }));
    expect(publishedEmployerDate(null, { corpus: "2099-11-30" })).toBe(pageDate("/perm-employers/[slug]", { corpus: "2099-11-30" }));
  });
});

describe("a template's day", () => {
  // Public templates only: the signed-in /cases pages and the /share links (noindex, never in the sitemap; the
  // recruitment share joined page-dates.json on Nov 24 2026) have no sitemap day to set.
  const templates = Object.keys(dates).filter((r) => r.includes("[") && !r.startsWith("/cases") && !r.startsWith("/share/"));

  it("is set by hand for every public template", () => {
    // A template left to git would take the day of any commit to anything it
    // imports, and re-date every page it serves.
    expect(templates.filter((r) => !(r in TEMPLATE_DAY))).toEqual([]);
    expect(Object.keys(TEMPLATE_DAY).filter((r) => !(r in dates))).toEqual([]);
  });

  it("is the hand-set day, never the git day", () => {
    for (const r of templates) expect(changed(r), r).toBe(TEMPLATE_DAY[r]);
  });

  it("is a date", () => {
    for (const [r, day] of Object.entries(TEMPLATE_DAY)) expect(day, r).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("still gives way to newer figures", () => {
    expect(pageDate("/perm-employers/[slug]", { corpus: "2099-01-01" })).toBe("2099-01-01");
    expect(pageDate("/perm-employers/[slug]", { corpus: "2001-01-01" })).toBe(TEMPLATE_DAY["/perm-employers/[slug]"]);
  });
});

describe("routeOf", () => {
  it("names a page by its own route", () => {
    expect(routeOf("/perm-queue")).toBe("/perm-queue");
    expect(routeOf("/")).toBe("/");
    expect(routeOf("/perm-queue/")).toBe("/perm-queue");
  });

  it("names a filled template by the template", () => {
    expect(routeOf("/perm-wages/software-developers")).toBe("/perm-wages/[slug]");
    expect(routeOf("/perm-queue/2025-11")).toBe("/perm-queue/[month]");
    expect(routeOf("/visa-bulletin/categories/eb2-india")).toBe("/visa-bulletin/categories/[line]");
  });

  it("prefers a fixed route over a template that would also match", () => {
    expect(routeOf("/perm-employers/compare")).toBe("/perm-employers/compare");
    expect(routeOf("/perm-employers/browse")).toBe("/perm-employers/browse");
    expect(routeOf("/perm-employers/browse/a")).toBe("/perm-employers/browse/[letter]");
  });

  it("names nothing for an address no route serves", () => {
    expect(routeOf("/no-such-page/at-all")).toBeNull();
  });
});

describe("the date table", () => {
  it("names only routes the app has", () => {
    expect(Object.keys(DATE_SOURCE).filter((r) => !(r in dates))).toEqual([]);
    expect([...OWN_DATE].filter((r) => !(r in dates))).toEqual([]);
  });

  it("is what the sitemap dates its pages by", () => {
    // The sitemap reads pageDate for every static page and family. A date
    // worked out beside it would let the lastmod and the "Updated" line drift.
    const build = readFileSync(path.join(ROOT, "src/lib/sitemap/build.ts"), "utf8");
    expect(build).toMatch(/const at = \(route: string\) => pageDate\(route, sources\)/);
    expect(build).not.toMatch(/lastModified: (?:dol|latest|asOf|queueAsOf|h1bAsOf|lastChanged \?\? fallback)\b/);
  });

  it("is what every page that dates itself reads", () => {
    for (const file of [
      "src/app/(site)/(public)/perm-employers/[slug]/page.tsx",
      "src/app/(site)/(public)/visa-bulletin/[month]/page.tsx",
      "src/components/h1b/H1bEmployersPage.tsx",
    ]) {
      const src = readFileSync(path.join(ROOT, file), "utf8");
      expect(src, file).toMatch(/<SiteBreadcrumbs date=\{updated\}(?: checkedAt=\{[^}]+\})? \/>/);
      expect(src, file).toMatch(/(?:pageDate|employerOwnDate|bulletinMonthDate)\(/);
    }
  });
});

describe("live day pages", () => {
  // Dec 1 2026: the April 1 day page said "Updated October 28, 2026" (its code's date) while its statuses were
  // this afternoon's. A page listing the sweep's statuses takes the sweep's day, as its month page does.
  it("take the sweep's day, like the month and the day's own parent pages", () => {
    for (const route of ["/perm-queue/[month]/[day]", "/perm-updates/[day]"]) {
      expect(DATE_SOURCE[route], route).toBe("sweep");
    }
  });
});

describe("a template under a page of live figures", () => {
  // The wage request months listed that day's requests under "Updated Dec 22" on Dec 25 2026: their list had a source and
  // they didn't, so only the hand-set day moved them.
  it("names its figures' source too, or works out its own day", () => {
    const missing = Object.keys(TEMPLATE_DAY).filter((route) => {
      const source = DATE_SOURCE[route.slice(0, route.lastIndexOf("/"))];
      return source && source !== "posts" && !DATE_SOURCE[route] && !OWN_DATE.has(route);
    });
    expect(missing).toEqual([]);
  });
});
