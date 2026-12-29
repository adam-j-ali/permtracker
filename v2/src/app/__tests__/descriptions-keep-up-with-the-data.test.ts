import { describe, expect, it } from "vitest";

import { DATASET_COVERAGE } from "@/lib/datasetCoverage";
import { CITABLE_FIGURES } from "@/lib/openData";
import { PAGE_RECORD } from "@/lib/pageRecord";
import { DATA_MENU_FOOTER, PAGE_NAMES, SECTIONS } from "@/lib/siteMap";
import { FORM_PAGES } from "@/lib/uscisForms";

/**
 * The pages that describe the product keep up with what it holds (P.5 of the Nov 27 2026 plan: everything current).
 *
 * The drift these hold: llms.txt and /open-data were written when the site was about PERM and DOL's files, and each
 * dataset or page added since had to be remembered in both. Three rules, each failing on the first thing forgotten:
 *   - every data page the site map files is listed in llms.txt, so an answer engine reading it sees the whole site;
 *   - every figure /open-data offers to quote names a page llms.txt lists;
 *   - every dataset the source lines describe is on /open-data (a figure to quote, or one of the two files), or is
 *     named below with the reason it isn't. A new dataset fails here until someone decides which.
 */

/** The addresses llms.txt lists: every page the record (src/lib/pageRecord.ts) files under one of its lists. */
function llmsPaths(): Set<string> {
  return new Set(PAGE_RECORD.filter((p) => p.llms !== undefined).map((p) => p.path));
}

/** llms.txt's entry for the form pages as a family, which names every form FORM_PAGES holds. */
const FORM_FAMILY = PAGE_RECORD.find((p) => p.family !== undefined && p.path.startsWith("/uscis-processing-times/"));

/** A form's own page counts as listed when llms.txt lists the form pages as a family naming it. */
function listed(href: string, paths: Set<string>): boolean {
  const bare = href.split("#")[0]!.split("?")[0]!;
  if (paths.has(bare)) return true;
  const form = /^\/uscis-processing-times\/([a-z0-9-]+)$/.exec(bare);
  const page = form === null ? undefined : FORM_PAGES.find((f) => f.slug === form[1]);
  return page !== undefined && (FORM_FAMILY?.about ?? "").includes(page.form);
}

/**
 * Why a dataset isn't a figure to quote on /open-data. "agency" is the agency's own published file, better fetched
 * from it (the page's own reasoning, src/lib/openData.ts); "compilation" is our count of an agency's records, which the
 * Terms keep (sections 4 and 6); "file" is one of the two downloads; "lookup" answers one case and holds no totals.
 */
const NOT_A_FIGURE_TO_QUOTE: Record<string, "agency" | "compilation" | "file" | "lookup"> = {
  // A record that ends in December 2024, searched and downloaded on the site's own search.
  "uscis-asylum-office-months": "agency",
  "uscis-fear-office-months": "agency",
  // USCIS's own file, searched and downloaded on the site's own search.
  "uscis-i407-offices": "agency",
  "uscis-i140-places": "agency",
  // CBP's live feed, searched and downloaded on the site's own search.
  "border-waits": "agency",
  "perm-cases": "compilation",
  "pw-disclosure": "compilation",
  "lca-disclosure": "compilation",
  "h2a-disclosure": "compilation",
  "h2b-disclosure": "compilation",
  "cw1-disclosure": "compilation",
  "daily-decisions": "compilation",
  entities: "compilation",
  "stage-cohorts": "compilation",
  "perm-pwd-links": "compilation",
  "perm-case-status": "compilation",
  "perm-case-status-full": "compilation",
  "pwd-status": "compilation",
  "lca-status": "compilation",
  "seasonal-postings": "compilation",
  "seasonal-status": "compilation",
  "live-recent": "compilation",
  "decisions-observed": "compilation",
  "review-stages": "compilation",
  "rfi-funnel": "compilation",
  "firm-email-domains": "compilation",
  "processing-times": "file",
  "visa-bulletin": "file",
  "uscis-filing-charts": "agency",
  "uscis-h2a-hub": "agency",
  "dol-selected-statistics": "agency",
  "uscis-h1b-annual": "agency",
  "dol-aewr": "agency",
  "uscis-siv": "agency",
  "uscis-annual-report": "agency",
  "ohss-yearbook": "agency",
  "uscis-case-status": "lookup",
  "nvc-timeframes": "agency",
  "visa-wait-times": "agency",
  "nvc-waiting-list": "agency",
  "refugee-admissions": "agency",
  "visa-annual-limits": "agency",
  "uscis-monthly-forms": "agency",
  "uscis-i140-counts": "agency",
  "uscis-i140-times": "agency",
  "i140-trends": "agency",
  debarments: "agency",
  "policy-comments": "agency",
  "whd-cases": "agency",
  "osha-inspections": "agency",
  "ppp-loans": "agency",
  "taa-petitions": "agency",
  "sam-exclusions": "agency",
  "uscis-i140-class-country": "agency",
  "uscis-i765-categories": "agency",
  "uscis-i765-pending-days": "agency",
  "uscis-net-backlog": "agency",
  "uscis-i907-premium": "agency",
  "uscis-n400-offices": "agency",
  "sevp-top-employers": "agency",
  "sevp-schools": "agency",
  onet: "agency",
  "bls-oews": "agency",
  "bls-projections": "agency",
  "oflc-wage-levels": "agency",
  "census-geo": "agency",
  "bea-rpp": "agency",
  "visa-issuances": "agency",
  "niv-issuances": "agency",
  "visa-refusals": "agency",
  "iv-scheduling": "agency",
  "uscis-h1b-hub": "agency",
  "eoir-hearing-links": "agency",
};

/**
 * Families decided once, by their names: news feeds and WARN lists are the agencies' own, and every community source
 * is offered merged, as "reported-cases" (each person once), never one source at a time.
 */
const FAMILIES: ReadonlyArray<[RegExp, string]> = [
  [/^(policy-notices|rule-pipeline)/, "a news feed, the agency's own"],
  [/^warn-notices/, "a state's WARN list, the agency's own"],
  [/^community-(sheet-|posts-|visastats$)/, "offered merged, as reported-cases"],
];

describe("llms.txt lists every data page the site map files", () => {
  const paths = llmsPaths();

  it("reads llms.txt's addresses", () => {
    expect(paths.size).toBeGreaterThan(80);
  });

  it("names each page in the Data menu and its footer", () => {
    const pages = [...SECTIONS, ...DATA_MENU_FOOTER].map((p) => p.href);
    expect(pages.length).toBeGreaterThan(60);
    expect(pages.filter((href) => !listed(href, paths))).toEqual([]);
  });

  it("names the page behind each figure /open-data offers to quote", () => {
    expect(CITABLE_FIGURES.map((f) => f.href).filter((href) => !listed(href, paths))).toEqual([]);
  });
});

/** llms.txt's data pages as the record lists them: each entry's path, and the family it names if it stands for one. */
function llmsEntries(): { path: string; family: string | null }[] {
  return PAGE_RECORD.filter((p) => p.llms === "data").map((p) => ({ path: p.path, family: p.family === undefined ? null : p.family }));
}

describe("llms.txt calls each page by its one name", () => {
  const entries = llmsEntries();

  it("reads llms.txt's data pages", () => {
    expect(entries.length).toBeGreaterThan(80);
  });

  it("types no label of its own: each comes from the site map, or names a family of pages", () => {
    expect(PAGE_RECORD.filter((p) => "label" in p || "name" in p).map((p) => p.path)).toEqual([]);
    const named = PAGE_RECORD.filter((p) => p.llms !== undefined && p.family === undefined);
    expect(named.filter((p) => !PAGE_NAMES.has(p.path)).map((p) => p.path)).toEqual([]);
  });

  it("lists every form page as a family that names each form", () => {
    expect(FORM_FAMILY?.family).toBe("One page per USCIS form");
    expect(FORM_PAGES.filter((f) => !(FORM_FAMILY?.about ?? "").includes(f.form)).map((f) => f.form)).toEqual([]);
  });

  it("names a family only where the site map names no page", () => {
    expect(entries.filter((e) => e.family !== null && PAGE_NAMES.has(e.path) && !/^One page per /.test(e.family)).map((e) => e.path)).toEqual([]);
  });

  it("lists the trust pages, the API terms and every A to Z index", () => {
    const paths = llmsPaths();
    const wanted = ["/editorial-standards", "/changelog/corrections", "/api-terms", "/perm-employers/browse", "/perm-attorneys/browse", "/perm-wages/browse", "/soc-codes/browse"];
    expect(wanted.filter((p) => !paths.has(p))).toEqual([]);
  });
});

describe("every dataset is on /open-data or says why not", () => {
  const citable = new Set(CITABLE_FIGURES.map((f) => f.dataset));
  const ids = Object.keys(DATASET_COVERAGE);

  it("places each dataset once: a figure to quote, a family, or a reason", () => {
    const unplaced = ids.filter(
      (id) => !citable.has(id) && !NOT_A_FIGURE_TO_QUOTE[id] && !FAMILIES.some(([re]) => re.test(id)),
    );
    expect(unplaced).toEqual([]);
    const twice = ids.filter((id) => citable.has(id) && (NOT_A_FIGURE_TO_QUOTE[id] || FAMILIES.some(([re]) => re.test(id))));
    expect(twice).toEqual([]);
  });

  it("keeps no reason for a dataset that's gone", () => {
    expect(Object.keys(NOT_A_FIGURE_TO_QUOTE).filter((id) => !(id in DATASET_COVERAGE))).toEqual([]);
  });

  it("offers our own sample and people's reports to quote, the two things only this site holds", () => {
    for (const id of ids.filter((x) => DATASET_COVERAGE[x]!.kind !== "official")) {
      const reason = NOT_A_FIGURE_TO_QUOTE[id];
      if (reason) expect(["compilation", "file", "lookup"], id).toContain(reason);
    }
    expect(citable).toContain("uscis-sample");
    expect(citable).toContain("reported-cases");
  });
});
