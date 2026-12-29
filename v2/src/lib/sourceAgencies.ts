/**
 * The agencies this site reads, named once. The press page, the methodology, the editorial standards, llms.txt, the
 * developer rules and the footer's links read this list; README.md is held to it by a test.
 *
 * Every dataset in DATASET_COVERAGE belongs to one of these, or to people's own reports
 * (source-agencies.test.ts), so a new source can't ship without a page saying who it is.
 */
import type { FinderProgram } from "./caseFinder";
import type { StepGroup } from "./reportedSummary";

export type AgencyKey =
  | "dol"
  | "uscis"
  | "state"
  | "justice"
  | "enforcement"
  | "courts"
  | "federal"
  | "states";

export interface SourceAgency {
  key: AgencyKey;
  name: string;
  /** The same name as it reads inside a sentence. */
  inline: string;
  /** What the site reads from it, in one line. */
  what: string;
  /** The agency's own page, for the footer's links; agencies without one aren't linked there. */
  href?: string;
}

export const SOURCE_AGENCIES: readonly SourceAgency[] = [
  {
    key: "dol",
    name: "Department of Labor", inline: "the Department of Labor",
    what: "Case status for every pending case, the quarterly disclosure files, processing times, wage tables and enforcement records",
    href: "https://www.dol.gov/agencies/eta/foreign-labor",
  },
  {
    key: "uscis",
    name: "USCIS", inline: "USCIS",
    what: "Quarterly processing and inventory data, posted processing times, and the case statuses we sample",
    href: "https://www.uscis.gov",
  },
  {
    key: "state",
    name: "State Department", inline: "the State Department",
    what: "Every visa bulletin, the National Visa Center's dates, consulate scheduling, and visas issued and refused",
    href: "https://travel.state.gov",
  },
  {
    key: "justice",
    name: "Immigration courts (EOIR)", inline: "the immigration courts (EOIR)",
    what: "The immigration courts' and appeals board's monthly case files",
    href: "https://www.justice.gov/eoir",
  },
  { key: "enforcement", name: "ICE and Customs and Border Protection", inline: "ICE and Customs and Border Protection", what: "Detention, border encounters, airport waits and student visa programs" },
  { key: "courts", name: "Federal courts", inline: "the federal courts", what: "Court decisions on immigration filings" },
  { key: "federal", name: "Other federal records", inline: "other federal files", what: "The Federal Register, Congress, the White House, the Census and other federal files" },
  { key: "states", name: "State layoff notices", inline: "state layoff notices", what: "The WARN notices states publish" },
];

/** The agencies as they read in a sentence: "A, B and C". */
export function agencyNames(): string {
  const names = SOURCE_AGENCIES.map((a) => a.inline);
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** The agency behind each green card step's own figure (the step pages in stepSources.ts). */
export const STEP_AGENCIES: Record<StepGroup, AgencyKey> = {
  i130: "uscis",
  h1b: "uscis",
  pwd: "dol",
  perm: "dol",
  i140: "uscis",
  i485: "uscis",
  consular: "state",
};

/** Each program the case search takes, by the name these pages use for it. */
export const PROGRAM_NAMES: Record<FinderProgram, string> = {
  perm: "PERM",
  pwd: "prevailing wage requests",
  lca: "H-1B",
  seasonal: "H-2A, H-2B and CW-1",
  h2a: "H-2A",
  h2b: "H-2B",
  cw1: "CW-1",
};

/** Ordered: the first rule that matches a dataset names its agency. "reports" is people's own. */
const RULES: ReadonlyArray<[RegExp, AgencyKey | "reports"]> = [
  [/^community-|^reported-cases$|^firm-email-domains$/, "reports"],
  [/^warn-/, "states"],
  [/^eoir-|^policy-notices-doj$/, "justice"],
  [/^ice-|^cbp-|^sevp-|^border-waits$|^policy-notices-ice$/, "enforcement"],
  [/^policy-notices-courts$/, "courts"],
  [/^uscis-|^i485-inventory$|^i140-trends$|^policy-notices-uscis/, "uscis"],
  [/^visa-|^niv-|^nvc-|^refugee-|^iv-scheduling$|^policy-notices-(state|embassies)$/, "state"],
  [
    /^(perm|pwd?|lca|h2a|h2b|cw1|seasonal|bls|oflc|whd|osha|dol)-|^(daily-decisions|entities|stage-cohorts|live-recent|decisions-observed|review-stages|rfi-funnel|processing-times|debarments|onet|taa-petitions|policy-notices-(oflc|dol|oig|balca))$/,
    "dol",
  ],
  [/^(policy-notices(-(pi|wh|congress|dockets))?|policy-comments|rule-pipeline(-agenda)?|census-geo|bea-rpp|ppp-loans|sam-exclusions|ohss-yearbook)$/, "federal"],
];

/** The agency (or "reports") a dataset comes from, or null for one no rule names. */
export function agencyOfDataset(dataset: string): AgencyKey | "reports" | null {
  return RULES.find(([re]) => re.test(dataset))?.[1] ?? null;
}
