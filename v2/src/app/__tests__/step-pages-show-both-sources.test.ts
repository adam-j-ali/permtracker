import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { ROAD_MENU_GROUPS } from "@/lib/road";
import { SECTIONS, type DataGroup } from "@/lib/siteMap";
import { STEP_PAGES } from "@/lib/stepSources";
import { pageSource } from "../../../test-utils/pageSource";

/**
 * Every page about a green card step shows both sources: the agency's own figure and people's reported cases
 * (StepBothSources), or is listed exempt with its reason (src/lib/stepSources.ts): every such page at once, and every
 * new one from now on (the owner's call, Nov 20 2026). A new page in a step's group of the site map fails here until
 * it's classified, and a listed page that drops the section fails too.
 */

/**
 * The site map's groups that are steps of the green card path, from the road itself (src/lib/road.ts), and the pages
 * outside them that are a step too. A copied list of the groups had missed the I-485 and the consulate since Nov 25 2026.
 */
const STEP_GROUPS: readonly DataGroup[] = ROAD_MENU_GROUPS;
const ALSO = ["/lca-cases", "/h1b-lottery-odds", "/green-card-timelines", "/tools/green-card-timeline", "/perm-case-status"];

const pageFile = (href: string) => join(process.cwd(), "src/app/(site)/(public)", href, "page.tsx");

describe("every step page shows both sources", () => {
  const stepPages = [...SECTIONS.filter((x) => STEP_GROUPS.includes(x.group as DataGroup)).map((x) => x.href), ...ALSO];

  it("classifies every page in a step's group: its steps, or why it's exempt", () => {
    const missing = stepPages.filter((href) => !(href in STEP_PAGES));
    expect(missing, "pages in a step's group of the site map with no entry in STEP_PAGES").toEqual([]);
  });

  it("renders the section on every page listed with steps, for those steps", () => {
    const offenders: string[] = [];
    for (const [href, page] of Object.entries(STEP_PAGES)) {
      if ("exempt" in page) continue;
      const file = pageFile(href);
      if (!existsSync(file)) {
        offenders.push(`${href}: no page file at ${file}`);
        continue;
      }
      const src = pageSource(file);
      if (!src.includes("<StepBothSources")) {
        offenders.push(`${href}: no <StepBothSources>`);
        continue;
      }
      for (const g of page.groups) {
        if (!new RegExp(`<StepBothSources[^>]*groups=\\{\\[[^\\]]*"${g}"`).test(src)) offenders.push(`${href}: ${g} not shown`);
      }
      if (!page.reported && !/<StepBothSources[^>]*reported=\{false\}/.test(src)) offenders.push(`${href}: should add the agency's figures only`);
    }
    expect(offenders).toEqual([]);
  });

  it("gives every exemption a reason", () => {
    for (const [href, page] of Object.entries(STEP_PAGES)) {
      if ("exempt" in page) expect(page.exempt.length, href).toBeGreaterThan(20);
    }
  });
});
