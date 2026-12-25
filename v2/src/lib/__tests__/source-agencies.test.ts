import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { FINDER_PROGRAMS } from "../caseFinder";
import { DATASET_COVERAGE } from "../datasetCoverage";
import { agencyNames, agencyOfDataset, PROGRAM_NAMES, SOURCE_AGENCIES } from "../sourceAgencies";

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
