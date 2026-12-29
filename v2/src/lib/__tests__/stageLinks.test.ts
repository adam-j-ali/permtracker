import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { OVERVIEW, SECTIONS } from "@/lib/siteMap";
import {
  PAST_PERM,
  STAGE_LINKS,
  articleStage,
  closingBoxFor,
  linksFor,
  stageForPath,
  stageProblems,
  type Stage,
} from "@/lib/stageLinks";
import { CONSULATE_BOX_LINKS, consulateBoxLinks, linksToItsOwnPage } from "@/lib/stageLinks";

/**
 * The gate over every step's links (N27 section B, Nov 29 2026): every data page ends with the box for its step and
 * at least the next step's link, and a page past PERM carries no PERM box and no link back to PERM (Nov 26 2026).
 */
const PUBLIC = join(process.cwd(), "src/app/(site)/(public)");
const STAGES = Object.keys(STAGE_LINKS) as Stage[];

function pageFile(href: string): string | null {
  const path = href.split("#")[0]!;
  const direct = join(PUBLIC, path, "page.tsx");
  if (existsSync(direct)) return direct;
  // A page drawn by a dynamic route: /uscis-processing-times/i-140 is [form].
  const parent = join(PUBLIC, path.split("/").slice(0, -1).join("/"));
  if (!existsSync(parent)) return null;
  const dyn = readdirSync(parent).find((d) => d.startsWith("[") && existsSync(join(parent, d, "page.tsx")));
  return dyn ? join(parent, dyn, "page.tsx") : null;
}

describe("every step's links", () => {
  it("has a next step, a tool and an alert, each a page the site map names", () => {
    for (const stage of STAGES) expect(stageProblems(STAGE_LINKS[stage], PAST_PERM.has(stage)), stage).toEqual([]);
  });

  it("links only to pages that exist", () => {
    for (const stage of STAGES) {
      const l = STAGE_LINKS[stage];
      for (const p of [l.before, ...l.next, l.tool, ...l.also]) {
        if (p) expect(pageFile(p.href), `${stage} -> ${p.href}`).not.toBeNull();
      }
      expect(pageFile(l.alert.href), `${stage} alert -> ${l.alert.href}`).not.toBeNull();
    }
  });

  it("catches a planted wrong box and a planted link back to PERM", () => {
    const i485 = STAGE_LINKS.i485;
    expect(stageProblems({ ...i485, box: "perm" }, true)).toContain("i485: past PERM, but ends with the perm box");
    expect(stageProblems({ ...i485, next: [{ href: "/perm-processing-times", name: "PERM processing times" }] }, true)).toContain(
      "i485: past PERM, but links /perm-processing-times",
    );
    expect(stageProblems({ ...i485, next: [] }, true)).toContain("i485: no next step");
    expect(stageProblems({ ...i485, tool: { href: "/nowhere", name: "/nowhere" } }, true)).toContain("i485: /nowhere has no name in the site map");
  });
});

describe("every data page", () => {
  const pages = [OVERVIEW.href, ...SECTIONS.map((s) => s.href)];

  it("has a step, a closing box for it, and a next step other than itself", () => {
    for (const href of pages) {
      const stage = stageForPath(href);
      expect(stage, href).not.toBeNull();
      const links = linksFor(stage!, href);
      expect(links.next.length + (links.tool ? 1 : 0), href).toBeGreaterThan(0);
      expect(links.next.length, `${href} has no next step`).toBeGreaterThan(0);
    }
  });

  it("past PERM, ends with a receipt, bulletin or consulate box and links no PERM page", () => {
    for (const href of pages) {
      const stage = stageForPath(href)!;
      if (!PAST_PERM.has(stage)) continue;
      expect(["receipt", "bulletin", "consulate"], href).toContain(closingBoxFor(href));
      const l = linksFor(stage, href);
      for (const p of [l.before, ...l.next, l.tool, ...l.also]) if (p) expect(p.href, href).not.toMatch(/^\/(perm-|pwd-|case-search)/);
    }
  });

  it("past PERM, draws no PERM case box in its own body", () => {
    const permBox = /<(CaseNextStep|CaseLookupForm|IndexLookup|ArticleCaseBox)\b/;
    // The probe: the pattern finds the box it guards against.
    expect(permBox.test('<CaseNextStep question="Waiting on a PERM case?" />')).toBe(true);
    for (const href of pages) {
      const stage = stageForPath(href)!;
      if (!PAST_PERM.has(stage)) continue;
      const file = pageFile(href);
      if (!file) continue;
      expect(readFileSync(file, "utf8"), href).not.toMatch(permBox);
    }
  });

  it("reads the steps the menu groups don't say by the address", () => {
    const cases: [string, Stage][] = [
      ["/uscis-processing-times", "uscis"],
      ["/uscis-processing-times/i-140", "i140"],
      ["/uscis-processing-times/i-485", "i485"],
      ["/uscis-processing-times/i-765", "i485"],
      ["/uscis-processing-times/n-400", "after"],
      ["/uscis-processing-times/i-130", "family"],
      ["/uscis-processing-times/i-129", "nonimmigrant"],
      ["/uscis-processing-times/i-589", "asylum"],
      ["/tools/asylum-clock", "asylum"],
      ["/uscis-processing-times/i-821d", "protected"],
      ["/uscis-processing-times/i-829", "after"],
      ["/uscis-processing-times/i-918", "form"],
      ["/uscis-case-status/i-485", "i485"],
      ["/uscis-case-status/i-129", "nonimmigrant"],
      ["/uscis-case-status/n-400", "after"],
      ["/uscis-case-status/i-290b", "form"],
      ["/uscis-processing-times/n-600k", "form"],
      ["/o1-visa-processing-time", "nonimmigrant"],
      ["/uscis-receipt-blocks/IOE09360", "uscis"],
      ["/uscis-case-status", "uscis"],
      ["/green-card-timelines", "uscis"],
      ["/visa-wait-times", "consular"],
      ["/visa-bulletin/categories/f2a-mexico", "familyVisa"],
      ["/visa-bulletin/categories/f4-india", "familyVisa"],
      ["/visa-bulletin/categories/eb2-india", "visa"],
      ["/tools/ead-extension", "i485"],
      ["/tools/which-green-card", "road"],
      ["/perm-case-status", "perm"],
      ["/today", "road"],
      ["/i485-by-field-office/tampa-florida", "i485"],
      ["/about", null as unknown as Stage],
    ];
    for (const [path, stage] of cases) expect([path, stageForPath(path)]).toEqual([path, stage]);
  });
});

describe("guides and posts", () => {
  const read = (type: "guides" | "blog") =>
    readdirSync(join(process.cwd(), "content", type))
      .filter((f) => f.endsWith(".mdx"))
      .map((f) => ({ slug: f.replace(/\.mdx$/, ""), category: /^category:\s*"?([\w-]+)"?/m.exec(readFileSync(join(process.cwd(), "content", type, f), "utf8"))?.[1] }));

  it("read their step from their address and topic", () => {
    const cases: [string, string | undefined, Stage][] = [
      ["i485-timeline-each-step", "green-card", "i485"],
      ["ead-renewal-no-automatic-extension", "green-card", "i485"],
      ["how-the-visa-bulletin-works", "green-card", "visa"],
      ["nvc-and-ds-260-after-an-approved-i140", "green-card", "consular"],
      ["visa-integrity-unit", "green-card", "consular"],
      ["i140-processing-times-and-premium", "green-card", "i140"],
      ["what-uscis-case-statuses-mean", "case-status", "uscis"],
      ["track-a-prevailing-wage-request", "wages", "pwd"],
      ["look-up-an-lca-by-number", "wages", "dol"],
      ["h2a-case-status-and-timing", "seasonal", "dol"],
      ["opt-to-green-card-employers", "employers", "students"],
      // "read" holds "ead": whole words only.
      ["read-the-denial-and-audit-rates", "queue", "perm"],
      ["check-perm-case-status", "case-status", "perm"],
    ];
    for (const [slug, category, stage] of cases) expect([slug, articleStage(slug, category)]).toEqual([slug, stage]);
  });

  it("reads an update post's step from the page it announces, and court and H-1B guides from their words", () => {
    expect(articleStage("follow-a-receipt-block", "Feature", "/uscis-receipt-blocks")).toBe("uscis");
    expect(articleStage("check-an-immigration-court-case", "case-status")).toBe("protected");
    expect(articleStage("h1b-worksite-change-amended-petition", "work-visas")).toBe("dol");
    expect(articleStage("h-1b1-visa", "work-visas")).toBe("dol");
    expect(articleStage("o-1b-visa", "work-visas")).toBe("nonimmigrant");
    expect(articleStage("form-i-130a", "green-card")).toBe("family");
    expect(articleStage("naturalized-or-derived-citizen", "green-card")).toBe("after");
    expect(articleStage("marrying-a-us-citizen", "green-card")).toBe("uscis");
    expect(articleStage("i-751-after-divorce-or-without-your-spouse", "green-card")).toBe("after");
    expect(articleStage("renewing-a-green-card", "green-card")).toBe("after");
    expect(articleStage("will-my-child-age-out", "green-card")).toBe("family");
    expect(articleStage("visa-refusal-codes", "green-card")).toBe("consular");
    expect(articleStage("cap-gap-what-it-covers", "work-visas")).toBe("students");
    expect(articleStage("h1b-weighted-lottery-worked-example", "work-visas")).toBe("dol");
    expect(articleStage("re-registering-for-tps", "case-status")).toBe("protected");
  });

  it("every article on a step past PERM ends without the PERM box", () => {
    for (const a of [...read("guides"), ...read("blog")]) {
      const stage = articleStage(a.slug, a.category);
      if (a.category === "green-card") expect(PAST_PERM.has(stage) || stage === "visa", a.slug).toBe(true);
      if (PAST_PERM.has(stage)) expect(["receipt", "bulletin", "consulate"], a.slug).toContain(STAGE_LINKS[stage].box);
    }
  });
});

describe("the no-employer page", () => {
  it("reads as the whole road, never as the PERM step it skips", () => {
    expect(stageForPath("/self-petition")).toBe("road");
  });
});

describe("the consulate box", () => {
  it.each(CONSULATE_BOX_LINKS.map((l) => l.href))("never links %s to itself", (href) => {
    const shown = consulateBoxLinks(`${href}#top`).map((l) => l.href);
    expect(shown).not.toContain(href);
    expect(shown).toHaveLength(CONSULATE_BOX_LINKS.length - 1);
  });
});

describe("a box on the page its own link names", () => {
  it("drops the consulate search on a consulate's page", () => {
    expect(consulateBoxLinks("/consular-posts/manila").map((l) => l.href)).toEqual(["/nvc-waiting-list"]);
  });
  it.each([["/perm-queue#month-alert", "/perm-queue"], ["/pwd-cases#month-alert", "/pwd-cases"]])("knows %s is on %s", (href, page) => {
    expect(linksToItsOwnPage(href, page)).toBe(true);
    expect(linksToItsOwnPage(href, `${page}/2025-11`)).toBe(false);
  });
});
