import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A page that says an answer stays in the reader's browser keeps that part out of click analytics, which would send
 * the words of the choice a reader picked.
 */
const SRC = path.resolve(__dirname, "../../..");
const SAYS = /(?:leaves?|stays? in) your browser/;

/** Where the promise is made, and the part it's about. */
const PROMISED: Record<string, string> = {
  "app/(site)/(public)/calculators/page.tsx": "components/tools/CompareMyOffer.tsx",
  "app/(site)/(public)/tools/asylum-clock/page.tsx": "components/tools/AsylumClockCalculator.tsx",
  "app/(site)/(public)/tools/unlawful-presence/page.tsx": "components/tools/UnlawfulPresenceCalculator.tsx",
  "app/(site)/(public)/uscis-account-reader/page.tsx": "components/tools/UscisAccountReader.tsx",
  "components/tools/CompareMyOffer.tsx": "components/tools/CompareMyOffer.tsx",
  "components/tools/DacaRenewalCalculator.tsx": "components/tools/DacaRenewalCalculator.tsx",
  "components/uscis/DacaRecord.tsx": "components/uscis/DacaRecord.tsx",
};

describe("what a tool says stays in the browser", () => {
  it("is marked so click analytics skips it", () => {
    for (const part of new Set([...Object.values(PROMISED), "components/tools/FormChooser.tsx", "components/tools/CspaCalculator.tsx"])) {
      expect(readFileSync(path.join(SRC, part), "utf8"), part).toMatch(/className="ph-no-capture[^>]*data-ph-no-capture/);
    }
  });

  it("is listed here wherever a page says it", () => {
    const said = globSync("{app,components}/**/*.tsx", { cwd: SRC })
      // The policy speaks of what the browser stores, not of a part on its own page.
      .filter((f) => !f.includes("__tests__") && !f.endsWith("(public)/privacy/page.tsx") && SAYS.test(readFileSync(path.join(SRC, f), "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "")))
      .sort();
    expect(said).toEqual(Object.keys(PROMISED).sort());
  });
});
