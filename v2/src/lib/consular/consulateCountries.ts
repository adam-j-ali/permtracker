/**
 * The country of each consulate that has an immigrant visa page here, by that page's own address segment: what a shared
 * timeline can name (convex/lib/communityTimeline.ts CONSULATE_OPEN), so its days reach that page's figures.
 *
 * State's scheduling tool (postCountries.ts, whose keys are the tool's own spellings) writes two of them another way
 * than their pages do ("Kuwait", "Ulaanbataar") and leaves out two that State's issuance tables name. Checked against
 * /consulates.json on Dec 26 2026: the same 144.
 */
import { POST_COUNTRY } from "./postCountries";

/** The tool's spelling, and the page's. */
const PAGE_OF: Readonly<Record<string, string>> = { kuwait: "kuwait-city", ulaanbataar: "ulaanbaatar" };

export const CONSULATE_COUNTRY: Readonly<Record<string, string>> = {
  ...Object.fromEntries(Object.entries(POST_COUNTRY).map(([slug, country]) => [PAGE_OF[slug] ?? slug, country.split(",")[0]!.trim()])),
  lisbon: "Portugal",
  "mexico-city": "Mexico",
};
