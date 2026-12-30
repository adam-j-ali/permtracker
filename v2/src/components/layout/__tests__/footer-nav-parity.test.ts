import { describe, expect, it } from "vitest";
import { readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import {
  CALCULATOR_PAGES,
  DATA_MENU_FOOTER,
  FOOTER_COLUMNS,
  FOOTER_LEGAL,
  HEADER_PAGES,
  LEARN_PAGES,
  PAGE_NAMES,
  SECTIONS,
  VISA_TIME_PAGES,
} from "@/lib/siteMap";

/**
 * Every public page can be reached from the header, its two menus or the
 * footer, and every one of them is called by its one name.
 *
 * The old footer and menus were transcribed separately and drifted: FAQ sat
 * under Product, Methodology was in the dropdown and nowhere in the footer,
 * and a whole reference cluster was reachable only from a side menu. They're
 * all read from lib/siteMap.ts now; this walks the page files so a new page
 * that's in no menu fails here instead of shipping unreachable.
 */

const PUBLIC = resolve(__dirname, "..", "..", "..", "app", "(site)", "(public)");

/** Every static public page (no [param] in its path). */
function staticPages(dir = PUBLIC, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (!statSync(p).isDirectory() || name.startsWith("[") || name.startsWith("_") || name === "__tests__") continue;
    if (existsSync(join(p, "page.tsx"))) out.push(`/${relative(PUBLIC, p)}`);
    staticPages(p, out);
  }
  return out;
}

/** Reached from the page they belong to, not from a menu, and why. */
const REACHED_FROM_PARENT: Record<string, string> = {
  ...Object.fromEntries(
    Object.values(VISA_TIME_PAGES)
      .filter((p) => p !== VISA_TIME_PAGES.o1)
      .map((p) => [p.href, "the list on /visa-processing-times"]),
  ),
  "/compare/uscis-apps": "the link under the lead on /compare, and every tracker page in it",
  "/perm-employers/browse": "the A to Z link on the employers list",
  "/perm-attorneys/browse": "the A to Z link on the law firms list",
  "/perm-wages/browse": "the A to Z link on the wages list",
  "/soc-codes/browse": "the A to Z strip on the SOC code finder",
  "/visa-bulletin/family": "a tab on the visa bulletin page",
  "/visa-bulletin/categories": "a tab on the visa bulletin page",
  "/developers/mcp": "the line under the heading of the API's page, and its AI assistants section",
  "/debarments/settlements": "the band on the debarments page, and every settled employer's page",
  "/niw-processing-time": "the NIW and EB-1A table on the self-petition page, the I-140 page's way on and the chooser's NIW result",
  "/humanitarian-parole": "a row under the list on the TPS page",
  "/refugee-admissions": "a row under the list on the TPS page",
  "/refugee-asylee-green-cards": "a row under the list on the TPS page, beside refugee admissions",
  "/diversity-visa": "a row under the list on the visa issuances page",
  "/uscis-form-editions": "the edition line on every form page, the filing fees page and the N-400 guide",
  "/uscis-filing-fees": "a link on the processing times page, the premium processing page, the green card cost page and every form page",
  "/premium-processing": "a link on the processing times page and each form page that can have it",
};

describe("every page is reachable, under one name", () => {
  const reachable = new Set<string>([
    "/",
    ...Object.values(HEADER_PAGES).map((p) => p.href),
    ...SECTIONS.map((p) => p.href),
    ...LEARN_PAGES.map((p) => p.href),
    ...DATA_MENU_FOOTER.map((p) => p.href),
    ...FOOTER_COLUMNS.flatMap((c) => c.pages.map((p) => p.href)),
    ...FOOTER_LEGAL.map((p) => p.href),
    // Calculators are in the Calculators index, its section list and the menu foot.
    ...CALCULATOR_PAGES.map((p) => p.href),
    ...Object.keys(REACHED_FROM_PARENT),
  ]);

  it("found the public pages", () => {
    expect(staticPages().length).toBeGreaterThan(80);
  });

  it("reaches every static public page from a menu, the footer or its parent", () => {
    expect(staticPages().filter((p) => !reachable.has(p))).toEqual([]);
  });

  it("names every footer link by the page's one name", () => {
    for (const c of FOOTER_COLUMNS) for (const p of c.pages) expect(p.name, p.href).toBe(PAGE_NAMES.get(p.href));
  });

  it("never points two footer links at one page", () => {
    const hrefs = [...FOOTER_COLUMNS.flatMap((c) => c.pages.map((p) => p.href)), ...FOOTER_LEGAL.map((p) => p.href)];
    expect(hrefs.length).toBe(new Set(hrefs).size);
  });

  it("keeps the footer to three columns", () => {
    expect(FOOTER_COLUMNS.map((c) => c.title)).toEqual(["Cases and data", "Learn", "PERM Tracker"]);
  });

  it("lists every Learn menu page in the footer too", () => {
    // The scorecard and the policy changes were in the Learn menu and missing from
    // the footer's Learn column, so a reader looking there had to search for them.
    const footer = new Set(FOOTER_COLUMNS.flatMap((c) => c.pages.map((p) => p.href)));
    expect(LEARN_PAGES.map((p) => p.href).filter((href) => !footer.has(href))).toEqual([]);
  });
});
