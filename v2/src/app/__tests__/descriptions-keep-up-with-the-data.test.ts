import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { DATASET_COVERAGE } from "@/lib/datasetCoverage";
import { CITABLE_FIGURES } from "@/lib/openData";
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

const LLMS = readFileSync("src/app/llms.txt/route.ts", "utf8");

/** The addresses llms.txt lists: its data pages' `path` fields and the links written with the site's address. */
function llmsPaths(): Set<string> {
  const paths = new Set<string>();
  for (const m of LLMS.matchAll(/path:\s*"(\/[^"]*)"/g)) paths.add(m[1]!);
  for (const m of LLMS.matchAll(/\$\{BASE_URL\}(\/[a-z0-9/-]*)/g)) paths.add(m[1]!);
  return paths;
}

/** A form's own page counts as listed when llms.txt lists the form pages as a family from FORM_PAGES. */
function listed(href: string, paths: Set<string>): boolean {
  const bare = href.split("#")[0]!.split("?")[0]!;
  if (paths.has(bare)) return true;
  const form = /^\/uscis-processing-times\/([a-z0-9-]+)$/.exec(bare);
  return form !== null && FORM_PAGES.some((f) => f.slug === form[1]) && LLMS.includes("FORM_PAGES.map(");
}

/**
 * Why a dataset isn't a figure to quote on /open-data. "agency" is the agency's own published file, better fetched
 * from it (the page's own reasoning, src/lib/openData.ts); "compilation" is our count of an agency's records, which the
 * Terms keep (sections 4 and 6); "file" is one of the two downloads; "lookup" answers one case and holds no totals.
 */
const NOT_A_FIGURE_TO_QUOTE: Record<string, "agency" | "compilation" | "file" | "lookup"> = {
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
  "eoir-courts": "compilation",
  "seasonal-status": "compilation",
  "live-recent": "compilation",
  "decisions-observed": "compilation",
  "review-stages": "compilation",
  "rfi-funnel": "compilation",
  "firm-email-domains": "compilation",
  "processing-times": "file",
  "visa-bulletin": "file",
  "uscis-case-status": "lookup",
  "nvc-timeframes": "agency",
  "visa-wait-times": "agency",
  "nvc-waiting-list": "agency",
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

/** llms.txt's data pages as the source lists them: each entry's path, and the family it names if it stands for one. */
function llmsEntries(): { path: string; family: string | null }[] {
  const block = LLMS.slice(LLMS.indexOf("const DATA_PAGES"), LLMS.indexOf("\n];\n", LLMS.indexOf("const DATA_PAGES")));
  return [...block.matchAll(/ {4}path: "(\/[^"]*)",\n(?: {4}family: "([^"]+)",\n)?/g)].map((m) => ({ path: m[1]!, family: m[2] ?? null }));
}

describe("llms.txt calls each page by its one name", () => {
  const entries = llmsEntries();

  it("reads llms.txt's data pages", () => {
    expect(entries.length).toBeGreaterThan(80);
  });

  it("types no label of its own: each comes from the site map, or names a family of pages", () => {
    const block = LLMS.slice(LLMS.indexOf("const DATA_PAGES"), LLMS.indexOf("\n];\n", LLMS.indexOf("const DATA_PAGES")));
    expect(block).not.toMatch(/^ {4}label:/m);
    expect(entries.filter((e) => e.family === null && !PAGE_NAMES.has(e.path)).map((e) => e.path)).toEqual([]);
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
