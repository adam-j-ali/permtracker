/**
 * Each step page's own words for the one layout (U1, Dec 2026): what its records count, what each measure is called,
 * the colour each is drawn in, and which cases the full search opens for a picture. The layout and its rules are
 * shared (src/components/board/step/, src/lib/step/); a step page differs from another only here and in its data.
 *
 * Plain data, so the server passes a scheme to the client picker as it is.
 */

import type { Program, Sort } from "@/lib/search/query";
import type { Period } from "@/lib/search/periods";
import { sortFor, writeSpan } from "@/lib/search/spans";
import { programWords, type SeasonalProgram } from "@/lib/seasonalPrograms";

export interface StepMeasure {
  key: string;
  /** "Certified": the card's and the key's name. */
  label: string;
  /** The bar part's fill, in the site's one status code. */
  fill: string;
}

export interface StepSeriesScheme {
  /** The record's key, the same as its packed record's (src/lib/step/record.ts). */
  key: string;
  /** The picture's heading: "Decided each working day". The words change with the bars' unit (pictureTitle). */
  title: Readonly<Record<"day" | "week" | "month" | "year", string>>;
  /** The measures, in the order each day's values are packed. */
  measures: readonly StepMeasure[];
  /** The full search's filter for the picture's cases: these programs, by this date. */
  search: { programs: readonly Program[]; date: "decided" | "filed"; sort: Sort };
  /** A period ending this few days before the last whole day is still growing: the agency adds late cases. */
  growingDays: number | null;
  /** Said beside a count that's still growing. */
  growingWords: string;
}

export interface StepScheme {
  /** The page's own address: shared links and the bars' taps go here. */
  path: string;
  /** "PERM": the step, in the picker's words. */
  name: string;
  series: readonly StepSeriesScheme[];
}

/** PERM's fills: certified green, denied red, withdrawn purple (the ink shades, 3:1 against the card in both themes). */
const PERM_DECIDED: StepSeriesScheme = {
  key: "decided",
  title: {
    day: "Decided each working day",
    week: "Decided each week",
    month: "Decided each month",
    year: "Decided each year",
  },
  measures: [
    { key: "certified", label: "Certified", fill: "bg-data-good-ink" },
    { key: "denied", label: "Denied", fill: "bg-data-bad-ink" },
    { key: "withdrawn", label: "Withdrawn", fill: "bg-data-purple-ink" },
  ],
  search: { programs: ["perm"], date: "decided", sort: "decided-desc" },
  growingDays: null,
  growingWords: "",
};

/**
 * Filed counts keep growing after the day: DOL's case-status service shows a case once DOL indexes it, and our walk
 * of its case numbers finds it on a later pass. A month is treated as unfinished for one month after it ends; it's
 * a cautious reading, not a measured settling time.
 */
const PERM_FILED: StepSeriesScheme = {
  key: "filed",
  title: { day: "Filed each day", week: "Filed each week", month: "Filed each month", year: "Filed each year" },
  measures: [{ key: "filed", label: "Filed", fill: "bg-chart-yellow" }],
  search: { programs: ["perm"], date: "filed", sort: "filed-desc" },
  growingDays: 31,
  growingWords: "still growing, DOL adds late cases",
};

export const PERM_STEP: StepScheme = { path: "/perm-queue", name: "PERM", series: [PERM_DECIDED, PERM_FILED] };

/**
 * PERM wage requests: the determinations DOL issued (the wage set), from its published files by the month it decided
 * them and our daily check by day after; and the requests filed. Withdrawals aren't a measure here: DOL's files of
 * decided requests carry determinations only, and a measure the older years can't count would read as none.
 */
const PWD_DECIDED: StepSeriesScheme = {
  key: "decided",
  title: {
    day: "Determinations each working day",
    week: "Determinations each week",
    month: "Determinations each month",
    year: "Determinations each year",
  },
  measures: [{ key: "issued", label: "Determinations", fill: "bg-data-good-ink" }],
  search: { programs: ["pwd"], date: "decided", sort: "decided-desc" },
  growingDays: null,
  growingWords: "",
};

const PWD_FILED: StepSeriesScheme = {
  key: "filed",
  title: {
    // The PERM board's words: "Requests filed each day" is the four-week card's heading on the same page.
    day: "Filed each day",
    week: "Filed each week",
    month: "Filed each month",
    year: "Filed each year",
  },
  measures: [{ key: "filed", label: "Filed", fill: "bg-chart-yellow" }],
  search: { programs: ["pwd"], date: "filed", sort: "filed-desc" },
  growingDays: 31,
  growingWords: "still growing, DOL adds late requests",
};

export const PWD_STEP: StepScheme = { path: "/pwd-cases", name: "PERM wage requests", series: [PWD_DECIDED, PWD_FILED] };

/**
 * H-1B LCAs (H-1B, H-1B1 and E-3): what DOL certified, denied or saw withdrawn, by the morning it issued them, from our
 * daily check (src/lib/step/lcaRecords.ts); and the LCAs filed. PERM's words and fills, so the two read alike, and none
 * repeats a heading of the LCA board's own ("LCAs filed each day" is its four-week card).
 */
const LCA_DECIDED: StepSeriesScheme = {
  ...PERM_DECIDED,
  search: { programs: ["lca"], date: "decided", sort: "decided-desc" },
};

/** Our check finds an LCA when its walk of DOL's case numbers reaches it: PERM's cautious month, not a measured lag. */
const LCA_FILED: StepSeriesScheme = {
  ...PERM_FILED,
  search: { programs: ["lca"], date: "filed", sort: "filed-desc" },
  growingWords: "still growing, our check finds late LCAs",
};

export const LCA_STEP: StepScheme = { path: "/lca-cases", name: "H-1B LCAs", series: [LCA_DECIDED, LCA_FILED] };

/** The full search's programs for each seasonal program. */
const SEASONAL_SEARCH: Readonly<Record<SeasonalProgram, readonly Program[]>> = {
  all: ["h2a", "h2b", "cw1"],
  "h-2a": ["h2a"],
  "h-2b": ["h2b"],
  "cw-1": ["cw1"],
};

/**
 * One seasonal program's step (/seasonal-cases): its applications DOL certified, denied or saw withdrawn, by DOL's
 * decision date (src/lib/step/seasonalRecords.ts), and its applications filed. "Applications" in every title: the
 * board's own cards count wage requests too, and its four-week card is "<program> filings filed each day".
 */
export function seasonalStep(program: SeasonalProgram): StepScheme {
  const programs = SEASONAL_SEARCH[program];
  return {
    path: "/seasonal-cases",
    name: `${programWords(program)} applications`,
    series: [
      {
        ...PERM_DECIDED,
        title: {
          day: "Applications decided each working day",
          week: "Applications decided each week",
          month: "Applications decided each month",
          year: "Applications decided each year",
        },
        search: { programs, date: "decided", sort: "decided-desc" },
      },
      {
        ...PERM_FILED,
        title: {
          day: "Applications filed each day",
          week: "Applications filed each week",
          month: "Applications filed each month",
          year: "Applications filed each year",
        },
        search: { programs, date: "filed", sort: "filed-desc" },
        growingWords: "still growing, our check finds late filings",
      },
    ],
  };
}

/** The full search for a picture's cases: the scheme's programs, its date inside the period. */
export function casesHref(s: StepSeriesScheme, p: Pick<Period, "start" | "end">): string {
  const { programs, date, sort } = s.search;
  const out = new URLSearchParams({ programs: programs.join(",") });
  writeSpan(out, date, p.start, p.end);
  const dates = { filedFrom: null, filedTo: null, decidedFrom: null, decidedTo: null, receivedFrom: null, receivedTo: null };
  const asked = date === "decided" ? { decidedFrom: p.start, decidedTo: p.end } : { filedFrom: p.start, filedTo: p.end };
  if (sort !== sortFor({ ...dates, ...asked })) out.set("sort", sort);
  return `/case-search?${out.toString()}`;
}
