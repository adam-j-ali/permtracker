/**
 * Where each humanitarian parole program stands, each line with the official page it's on and that page's day. One
 * list: the page's table, its questions and its source list all read it. Read it again before changing a status.
 */

import type { CaseStatusTint } from "@/lib/statusTone";

export const PAROLE_READ = "December 29, 2026";

export interface ParoleSource {
  label: string;
  href: string;
}

const USCIS = "https://www.uscis.gov";
const FR = "https://www.federalregister.gov/documents";

export const PAROLE_SOURCES = {
  i134a: { label: "USCIS alert on Form I-134A, January 28, 2025", href: `${USCIS}/newsroom/alerts/update-on-form-i-134a` },
  chnv: { label: "Federal Register, March 25, 2025", href: `${FR}/2025/03/25/2025-05128/termination-of-parole-processes-for-cubans-haitians-nicaraguans-and-venezuelans` },
  chnvCourt: {
    label: "USCIS on the Supreme Court's May 30, 2025 order",
    href: `${USCIS}/newsroom/alerts/litigation-related-update-supreme-court-stay-of-chnv-preliminary-injunction`,
  },
  frp: {
    label: "Federal Register, December 11, 2026",
    href: `${FR}/2026/12/11/2026-25224/termination-of-family-reunification-parole-processes-for-colombians-cubans-ecuadorians-guatemalans`,
  },
  i131: { label: "USCIS's Form I-131 page, reviewed December 21, 2026", href: `${USCIS}/i-131` },
  parole: { label: "USCIS's humanitarian parole page, reviewed October 5, 2026", href: `${USCIS}/humanitarian/humanitarian_parole` },
} satisfies Record<string, ParoleSource>;

export interface ParoleProgram {
  name: string;
  /** Who it was or is for. */
  who: string;
  /** New requests, then people already paroled: a few words each, coloured by what they mean for the reader. */
  newRequests: { text: string; tint: CaseStatusTint };
  already: { text: string; tint: CaseStatusTint };
  sources: readonly ParoleSource[];
}

const S = PAROLE_SOURCES;

export const PAROLE_PROGRAMS: readonly ParoleProgram[] = [
  {
    name: "CHNV parole",
    who: "Cubans, Haitians, Nicaraguans and Venezuelans with a U.S. supporter.",
    newRequests: { text: "Ended", tint: "bad" },
    already: { text: "Ended April 24, 2025, unless DHS decided otherwise for you", tint: "bad" },
    sources: [S.chnv, S.chnvCourt],
  },
  {
    name: "Family reunification parole",
    who: "Relatives of an approved I-130 from Colombia, Cuba, Ecuador, El Salvador, Guatemala, Haiti and Honduras.",
    newRequests: { text: "Ended", tint: "bad" },
    already: { text: "60 days from a new notice, unless an I-485 was in by December 11, 2026", tint: "bad" },
    sources: [S.frp],
  },
  {
    name: "Uniting for Ukraine",
    who: "Ukrainians and their immediate family.",
    newRequests: { text: "Paused: no new I-134A", tint: "wait" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.i134a, S.i131],
  },
  {
    name: "Afghans paroled after July 31, 2021",
    who: "Afghans already in the United States.",
    newRequests: { text: "See case-by-case parole", tint: "flat" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.i131],
  },
  {
    name: "Case-by-case parole",
    who: "Anyone outside the United States with an urgent humanitarian reason or a significant public benefit.",
    newRequests: { text: "Taken on Form I-131 with a supporter's I-134", tint: "good" },
    already: { text: "Re-parole on Form I-131", tint: "good" },
    sources: [S.parole],
  },
];

/** The deadline that ends family reunification parole: 60 days from the date of each person's own notice. */
export const FRP_NOTICE_DAYS = 60;
