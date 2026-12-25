import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { FINDER_PROGRAMS } from "../caseFinder";
import { DATASET_COVERAGE } from "../datasetCoverage";
import { agencyNames, agencyOfDataset, PROGRAM_NAMES, SOURCE_AGENCIES, STEP_AGENCIES } from "../sourceAgencies";
import { STEP_PAGES } from "../stepSources";

/**
 * A new source or program has to reach the pages that describe the site: every dataset belongs to a named agency (or
 * to people's own reports), every program has a name, and the pages read those lists or name each one.
 */
const ROOT = join(__dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** The names a text leaves out. */
const missing = (text: string, names: readonly string[]) => names.filter((n) => !text.includes(n));

const unmapped = (datasets: readonly string[]) => datasets.filter((d) => agencyOfDataset(d) === null);
const unnamed = (programs: readonly string[]) => programs.filter((p) => !(p in PROGRAM_NAMES));

/** Every page that describes the site. */
const DESCRIBING = [
  ...["about", "accessibility", "changelog", "contact", "developers", "editorial-standards", "extension", "faq", "for-attorneys", "for-employers", "glossary", "methodology", "open-data", "press", "status"].map(
    (p) => `src/app/(site)/(public)/${p}/page.tsx`,
  ),
  "src/app/llms.txt/route.ts",
  "src/components/layout/Footer.tsx",
];

/** One agency by any of the names the pages use for it. */
const AGENCY =
  "(?:the )?(?:U\\.S\\. )?(?:Department of Labor|Labor Department|DOL(?:&apos;s|'s)?|USCIS|State Department|Department of State|Justice Department|EOIR|ICE|CBP|Customs and Border Protection)";

/** Whether a source writes out three or more agencies, as a run in prose or as entries of its own list. */
function typesAgencyList(source: string): boolean {
  const text = source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "").replace(/\s+/g, " ");
  const run = new RegExp(`${AGENCY}(?:(?:\\s*,\\s*(?:and |or )?|\\s+and\\s+|\\s+or\\s+)${AGENCY}){2,}`);
  const entry = new RegExp(`(?:name|agency):\\s*["']${AGENCY}["']`, "g");
  return run.test(text) || (text.match(entry)?.length ?? 0) >= 3;
}

/** The step groups with no agency on the list. */
function stepsWithoutAgency(groups: readonly string[]): string[] {
  const keys = new Set<string>(SOURCE_AGENCIES.map((a) => a.key));
  return groups.filter((g) => !keys.has((STEP_AGENCIES as Record<string, string>)[g] ?? ""));
}

/** Pages that render the shared list: the marker each must hold. */
const RENDERED: Array<[string, RegExp]> = [
  ["src/app/(site)/(public)/press/page.tsx", /SOURCE_AGENCIES/],
  ["src/app/(site)/(public)/methodology/page.tsx", /SOURCE_AGENCIES/],
  ["src/app/(site)/(public)/editorial-standards/page.tsx", /agencyNames\(\)/],
  ["src/app/(site)/(public)/developers/page.tsx", /agencyNames\(\)/],
  ["src/app/llms.txt/route.ts", /agencyNames\(\)/],
  ["src/components/layout/Footer.tsx", /SOURCE_AGENCIES/],
];

describe("the pages that describe the site name every source and program", () => {
  it("puts every dataset under an agency or people's reports", () => {
    expect(unmapped(Object.keys(DATASET_COVERAGE))).toEqual([]);
  });

  it("puts every dataset's agency on the list", () => {
    const keys = new Set<string>(SOURCE_AGENCIES.map((a) => a.key));
    const lacking = Object.keys(DATASET_COVERAGE)
      .map((d) => agencyOfDataset(d))
      .filter((k) => k !== null && k !== "reports" && !keys.has(k));
    expect(lacking).toEqual([]);
  });

  it("puts every step page's agency on the list", () => {
    expect(stepsWithoutAgency(Object.values(STEP_PAGES).flatMap((p) => ("groups" in p ? p.groups : [])))).toEqual([]);
    expect(stepsWithoutAgency(["perm", "zzz-step"])).toEqual(["zzz-step"]);
  });

  it("types no list of three or more agencies on a page that describes the site", () => {
    expect(DESCRIBING.filter((path) => typesAgencyList(read(path)))).toEqual([]);
    // Controls: a list in prose and one of entries are seen; a sentence naming two agencies isn't.
    expect(typesAgencyList("It reads what DOL, USCIS and the State Department publish.")).toBe(true);
    expect(typesAgencyList('[{ name: "USCIS" }, { agency: "State Department" }, { name: "DOL" }]')).toBe(true);
    expect(typesAgencyList("From U.S. Department of State and Department of Labor records.")).toBe(false);
  });

  it("flags a made-up dataset and program", () => {
    expect(unmapped(["perm-cases", "zzz-new-feed"])).toEqual(["zzz-new-feed"]);
    expect(unnamed(["perm", "zzz-visa"])).toEqual(["zzz-visa"]);
    expect(missing(agencyNames(), ["Department of Labor", "Office of Nothing"])).toEqual(["Office of Nothing"]);
  });

  it("names every program the case search takes", () => {
    expect(unnamed(FINDER_PROGRAMS)).toEqual([]);
    const readme = read("../README.md");
    expect(missing(readme, FINDER_PROGRAMS.map((p) => (p === "lca" ? "H-1B" : p === "pwd" ? "wage requests" : PROGRAM_NAMES[p].split(/,| and /)[0]!)))).toEqual([]);
  });

  it.each(RENDERED)("%s reads the shared list", (path, marker) => {
    expect(read(path)).toMatch(marker);
  });

  it("names every agency in the README", () => {
    expect(
      missing(
        read("../README.md").toLowerCase(),
        SOURCE_AGENCIES.map((a) => a.name.toLowerCase()),
      ),
    ).toEqual([]);
  });
});
